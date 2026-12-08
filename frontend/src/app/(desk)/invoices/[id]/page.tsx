"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  ApprovalBlockedModal,
  ConfirmActionModal,
  FriendlyNoticeModal,
} from "@/components/AuditDialogs";
import { DocumentPreviewPane } from "@/components/desk/DocumentPreviewPane";
import { InvoiceAuditHistory } from "@/components/desk/InvoiceAuditHistory";
import {
  partitionVerificationLogs,
  VerificationLedgerList,
} from "@/components/desk/VerificationLedgerList";
import { InvoiceStatusBadge } from "@/components/StatusBadge";
import {
  ApiError,
  deleteInvoiceById,
  fetchInvoiceDetail,
  getFriendlyErrorSummary,
  submitInvoiceReview,
} from "@/lib/api";
import type {
  FailingCheckItem,
  FieldSourceMeta,
  HumanReviewPayload,
  InvoiceDetail,
  InvoiceLineItem,
} from "@/types/invoice";

type ReviewTab =
  | "general"
  | "financial"
  | "line_items"
  | "verification"
  | "grounding";

const REVIEW_TABS: { id: ReviewTab; label: string }[] = [
  { id: "general", label: "General" },
  { id: "financial", label: "Financial" },
  { id: "line_items", label: "Line Items" },
  { id: "verification", label: "Verification" },
  { id: "grounding", label: "Source Grounding" },
];

function toNumOrNull(val: string): number | null {
  if (val.trim() === "") return null;
  const n = Number(val);
  return Number.isNaN(n) ? null : n;
}

function formatMoney(amount: number | null, currency: string): string {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return "—";
  }
  return `${currency || "USD"} ${Number(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function InvoiceReviewContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const invoiceId = params?.id || "";

  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ReviewTab>("general");

  const [vendorName, setVendorName] = useState("");
  const [vendorTaxId, setVendorTaxId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [poNumber, setPoNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [subtotal, setSubtotal] = useState("");
  const [taxAmount, setTaxAmount] = useState("");
  const [discountAmount, setDiscountAmount] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([]);
  const [reviewerNotes, setReviewerNotes] = useState("");

  const [showOverridePanel, setShowOverridePanel] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [submittingAction, setSubmittingAction] = useState<
    null | "save" | "approve" | "reject" | "reopen"
  >(null);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [blockedModal, setBlockedModal] = useState<{
    open: boolean;
    title: string;
    message: string;
    failingChecks: FailingCheckItem[];
  }>({
    open: false,
    title: "Approval Blocked",
    message: "",
    failingChecks: [],
  });

  const [noticeModal, setNoticeModal] = useState<{
    open: boolean;
    title: string;
    message: string;
    severity: "success" | "warning" | "error";
  }>({
    open: false,
    title: "",
    message: "",
    severity: "warning",
  });

  const overrideSectionRef = useRef<HTMLDivElement | null>(null);

  const hydrateFromDetail = useCallback((detail: InvoiceDetail) => {
    setInvoice(detail);
    setVendorName(detail.vendor_name || "");
    setVendorTaxId(detail.vendor_tax_id || "");
    setInvoiceNumber(detail.invoice_number || "");
    setPoNumber(detail.purchase_order_number || "");
    setInvoiceDate(detail.invoice_date ? detail.invoice_date.slice(0, 10) : "");
    setDueDate(detail.due_date ? detail.due_date.slice(0, 10) : "");
    setCurrency(detail.currency || "USD");
    setSubtotal(detail.subtotal !== null ? String(detail.subtotal) : "");
    setTaxAmount(detail.tax_amount !== null ? String(detail.tax_amount) : "");
    setDiscountAmount(
      detail.discount_amount !== null ? String(detail.discount_amount) : ""
    );
    setTotalAmount(
      detail.total_amount !== null ? String(detail.total_amount) : ""
    );
    setLineItems(
      (detail.line_items || []).map((li) => ({
        id: li.id,
        invoice_id: li.invoice_id,
        description: li.description || "",
        quantity: li.quantity,
        unit_price: li.unit_price,
        tax_rate: li.tax_rate,
        line_total: li.line_total,
        source_quote: li.source_quote,
      }))
    );
    setReviewerNotes(detail.reviewer_notes || "");
    setShowOverridePanel(false);
    setOverrideReason("");
  }, []);

  const loadDetail = useCallback(async () => {
    if (!invoiceId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const detail = await fetchInvoiceDetail(invoiceId);
      hydrateFromDetail(detail);
    } catch (err) {
      const friendly = getFriendlyErrorSummary(err);
      setLoadError(friendly.message);
      setNoticeModal({
        open: true,
        title: friendly.title,
        message: friendly.message,
        severity: friendly.severity,
      });
    } finally {
      setLoading(false);
    }
  }, [invoiceId, hydrateFromDetail]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const liveMath = useMemo(() => {
    const linesSum = Number(
      lineItems
        .reduce((acc, item) => acc + (Number(item.line_total) || 0), 0)
        .toFixed(2)
    );
    const subNum = toNumOrNull(subtotal);
    const taxNum = toNumOrNull(taxAmount) ?? 0;
    const discNum = toNumOrNull(discountAmount) ?? 0;
    const totNum = toNumOrNull(totalAmount);

    const subtotalDelta =
      subNum !== null ? Number((linesSum - subNum).toFixed(2)) : 0;
    const expectedTotal =
      subNum !== null
        ? Number((subNum + taxNum - discNum).toFixed(2))
        : null;
    const totalDelta =
      totNum !== null && expectedTotal !== null
        ? Number((expectedTotal - totNum).toFixed(2))
        : 0;

    return {
      linesSum,
      subtotalDelta,
      expectedTotal,
      totalDelta,
      hasDiscrepancy:
        Math.abs(subtotalDelta) > 0.01 || Math.abs(totalDelta) > 0.01,
    };
  }, [lineItems, subtotal, taxAmount, discountAmount, totalAmount]);

  const fieldSources: Record<string, FieldSourceMeta> = useMemo(
    () => invoice?.extracted_json?.field_sources || {},
    [invoice]
  );

  const groundingStats = useMemo(() => {
    const entries = Object.entries(fieldSources);
    const verifiedCount = entries.filter(([, m]) => m?.verified).length;
    return { verifiedCount, totalCount: entries.length };
  }, [fieldSources]);

  const partitionedLogs = useMemo(
    () => partitionVerificationLogs(invoice?.verification_logs || []),
    [invoice]
  );

  const duplicateWarningMessage = useMemo(() => {
    const dupLog = (invoice?.verification_logs || []).find(
      (c) =>
        (c.check_name === "duplicate_check" ||
          c.check_name === "fuzzy_duplicate_check") &&
        (c.severity || c.status || "").toLowerCase() !== "pass"
    );
    return dupLog?.message || null;
  }, [invoice]);

  const isApproved = (invoice?.status || "").toLowerCase() === "approved";
  const isRejected = (invoice?.status || "").toLowerCase() === "rejected";
  const submitting = submittingAction !== null;

  function renderSourceBadge(fieldKey: string) {
    const meta = fieldSources[fieldKey];
    if (!meta) return null;
    if (meta.verified) {
      return (
        <span
          title={meta.source_quote ? `Source: "${meta.source_quote}"` : "Grounded"}
          className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-800"
        >
          <ShieldCheck className="h-3 w-3 text-emerald-700" /> Grounded
        </span>
      );
    }
    return (
      <span
        title={meta.warning || "Not matched verbatim in source text"}
        className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-800"
      >
        <AlertTriangle className="h-3 w-3 text-amber-700" /> Unverified
      </span>
    );
  }

  function buildPayload(
    targetStatus?: "approved" | "rejected" | "needs_review",
    overrideCritical = false
  ): HumanReviewPayload {
    return {
      vendor_name: vendorName.trim() || null,
      vendor_tax_id: vendorTaxId.trim() || null,
      invoice_number: invoiceNumber.trim() || null,
      purchase_order_number: poNumber.trim() || null,
      invoice_date: invoiceDate.trim() || null,
      due_date: dueDate.trim() || null,
      currency: (currency.trim() || "USD").toUpperCase(),
      subtotal: toNumOrNull(subtotal),
      tax_amount: toNumOrNull(taxAmount),
      discount_amount: toNumOrNull(discountAmount),
      total_amount: toNumOrNull(totalAmount),
      reviewer_notes: reviewerNotes.trim() || null,
      status: targetStatus ?? null,
      override_critical: overrideCritical,
      override_reason: overrideCritical ? overrideReason.trim() : null,
      line_items: lineItems.map((li) => ({
        id: li.id,
        description: li.description,
        quantity: li.quantity,
        unit_price: li.unit_price,
        tax_rate: li.tax_rate,
        line_total: li.line_total,
        source_quote: li.source_quote,
      })),
    };
  }

  async function handleAction(
    targetStatus?: "approved" | "rejected" | "needs_review",
    overrideCritical = false
  ) {
    if (!invoice || submitting) return;
    const key =
      targetStatus === "approved"
        ? "approve"
        : targetStatus === "rejected"
        ? "reject"
        : targetStatus === "needs_review"
        ? "reopen"
        : "save";

    setSubmittingAction(key);
    try {
      const updated = await submitInvoiceReview(
        invoice.id,
        buildPayload(targetStatus, overrideCritical)
      );
      hydrateFromDetail(updated);
      setNoticeModal({
        open: true,
        title:
          targetStatus === "approved"
            ? overrideCritical
              ? "Override Logged & Approved"
              : "Invoice Approved"
            : targetStatus === "rejected"
            ? "Invoice Rejected"
            : targetStatus === "needs_review"
            ? "Invoice Reopened"
            : "Changes Saved & Re-Verified",
        message:
          targetStatus === "approved"
            ? overrideCritical
              ? "Policy override recorded and invoice marked Approved."
              : "All deterministic checks passed and the invoice is Approved."
            : targetStatus === "rejected"
            ? "Invoice marked Rejected."
            : targetStatus === "needs_review"
            ? "Invoice reopened for audit review."
            : "Invoice fields saved and deterministic verification re-executed.",
        severity: "success",
      });
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status === 409 &&
        (err.code === "APPROVAL_BLOCKED" ||
          err.code === "REJECTED_REAPPROVAL_BLOCKED" ||
          (err.failingChecks && err.failingChecks.length > 0))
      ) {
        setBlockedModal({
          open: true,
          title: err.title || "Approval Blocked",
          message: err.detail,
          failingChecks: err.failingChecks || [],
        });
      } else {
        const friendly = getFriendlyErrorSummary(err);
        setNoticeModal({
          open: true,
          title: friendly.title,
          message: friendly.message,
          severity: friendly.severity,
        });
      }
    } finally {
      setSubmittingAction(null);
    }
  }

  async function handleConfirmDelete() {
    if (!invoice || deleting) return;
    setDeleting(true);
    try {
      await deleteInvoiceById(invoice.id);
      setDeleteConfirmOpen(false);
      router.push("/dashboard");
    } catch (err) {
      setDeleteConfirmOpen(false);
      const friendly = getFriendlyErrorSummary(err);
      setNoticeModal({
        open: true,
        title: friendly.title,
        message: friendly.message,
        severity: friendly.severity,
      });
    } finally {
      setDeleting(false);
    }
  }

  function updateLineItem(
    idx: number,
    patch: Partial<InvoiceLineItem>,
    recalcTotal = false
  ) {
    setLineItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const next = { ...item, ...patch };
        if (recalcTotal) {
          const q = Number(next.quantity) || 0;
          const p = Number(next.unit_price) || 0;
          next.line_total = Number((q * p).toFixed(2));
        }
        return next;
      })
    );
  }

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center gap-2.5 rounded-xl border border-stone-200 bg-white text-xs text-stone-500 shadow-2xs">
        <Loader2 className="h-4 w-4 animate-spin text-amber-700" />
        Loading invoice review workspace...
      </div>
    );
  }

  if (loadError || !invoice) {
    return (
      <div className="rounded-xl border border-stone-200 bg-white p-10 text-center shadow-2xs">
        <p className="text-xs font-medium text-red-800">
          {loadError || "Invoice not found."}
        </p>
        <Link
          href="/dashboard"
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white hover:bg-stone-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
        </Link>
      </div>
    );
  }

  const criticalCount = partitionedLogs.critical.length;
  const warningCount = partitionedLogs.warnings.length;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {/* Compact Sub-Header Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 transition hover:text-[#141413]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Dashboard
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/policy"
            className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 shadow-2xs transition hover:bg-stone-50"
          >
            Policy & RAG
          </Link>
          <button
            type="button"
            onClick={() => setDeleteConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      </div>

      {/* Two-Column Split Workspace (~40% Left Preview / ~60% Right Independent Scroll) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 md:grid-cols-12 md:overflow-hidden">
        {/* LEFT PANEL (~40% -> 5/12 cols): Fixed / Non-Moving Preview */}
        <div className="min-h-0 md:col-span-5 md:h-full">
          <DocumentPreviewPane
            fileName={invoice.file_name}
            fileUrl={invoice.file_url}
            mimeType={invoice.mime_type}
            rawText={invoice.extracted_json?.raw_text}
            extractionMethod={invoice.extracted_json?.extraction_method}
          />
        </div>

        {/* RIGHT PANEL (~60% -> 7/12 cols): Independently Scrollable Review Content */}
        <div className="min-h-0 space-y-5 md:col-span-7 md:h-full md:overflow-y-auto md:pr-1.5">
          {/* Persistent Summary Bar */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setActiveTab("verification")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setActiveTab("verification");
              }
            }}
            className="cursor-pointer rounded-xl border border-stone-200/90 bg-white p-4 shadow-2xs transition hover:border-stone-300"
            title="Click to open Verification ledger"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="truncate font-serif text-xl font-semibold text-[#141413]">
                    {invoice.vendor_name || invoice.file_name}
                  </h2>
                  <InvoiceStatusBadge status={invoice.status} />
                </div>
                <p className="mt-1 font-mono text-xs text-stone-500">
                  INV #{invoice.invoice_number || "N/A"} ·{" "}
                  {formatMoney(invoice.total_amount, invoice.currency)} ·{" "}
                  {groundingStats.verifiedCount}/{groundingStats.totalCount}{" "}
                  fields grounded
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                    criticalCount > 0
                      ? "border-red-200 bg-red-50 text-red-800"
                      : "border-stone-200 bg-[#FAF8F5] text-stone-600"
                  }`}
                >
                  {criticalCount} {criticalCount === 1 ? "critical" : "critical"}
                </span>
                <span
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                    warningCount > 0
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : "border-stone-200 bg-[#FAF8F5] text-stone-600"
                  }`}
                >
                  {warningCount} {warningCount === 1 ? "warning" : "warnings"}
                </span>
              </div>
            </div>

            {duplicateWarningMessage && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
                <span className="font-semibold">Duplicate Warning: </span>
                {duplicateWarningMessage}
              </div>
            )}
          </div>

          {/* 5 Review Tabs + Active Tab Card */}
          <div className="rounded-xl border border-stone-200/90 bg-white shadow-2xs">
            <div
              className="flex flex-wrap gap-1 border-b border-stone-200/80 bg-[#FAF8F5] px-3 pt-2.5"
              role="tablist"
              aria-label="Invoice review sections"
            >
              {REVIEW_TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-t-lg border-t border-x px-3.5 py-2 text-xs font-medium transition ${
                      selected
                        ? "border-stone-200/90 bg-white text-[#141413] shadow-2xs"
                        : "border-transparent text-stone-600 hover:bg-white/60 hover:text-stone-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="p-5">
              {activeTab === "general" && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-stone-700">
                        Vendor Name
                      </label>
                      {renderSourceBadge("vendor_name")}
                    </div>
                    <input
                      type="text"
                      value={vendorName}
                      onChange={(e) => setVendorName(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-2 text-xs text-stone-900 focus:border-[#1C1B19] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-stone-700">
                        Vendor Tax ID / GSTIN
                      </label>
                      {renderSourceBadge("vendor_tax_id")}
                    </div>
                    <input
                      type="text"
                      value={vendorTaxId}
                      onChange={(e) => setVendorTaxId(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-2 font-mono text-xs text-stone-900 focus:border-[#1C1B19] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-stone-700">
                        Invoice Number
                      </label>
                      {renderSourceBadge("invoice_number")}
                    </div>
                    <input
                      type="text"
                      value={invoiceNumber}
                      onChange={(e) => setInvoiceNumber(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-2 font-mono text-xs text-stone-900 focus:border-[#1C1B19] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-stone-700">
                        PO Number
                      </label>
                      {renderSourceBadge("purchase_order_number")}
                    </div>
                    <input
                      type="text"
                      value={poNumber}
                      onChange={(e) => setPoNumber(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-2 font-mono text-xs text-stone-900 focus:border-[#1C1B19] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-stone-700">
                        Invoice Date
                      </label>
                      {renderSourceBadge("invoice_date")}
                    </div>
                    <input
                      type="date"
                      value={invoiceDate}
                      onChange={(e) => setInvoiceDate(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-2 font-mono text-xs text-stone-900 focus:border-[#1C1B19] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-stone-700">
                        Due Date
                      </label>
                      {renderSourceBadge("due_date")}
                    </div>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-2 font-mono text-xs text-stone-900 focus:border-[#1C1B19] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-stone-700">
                        Currency
                      </label>
                      {renderSourceBadge("currency")}
                    </div>
                    <input
                      type="text"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                      className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-2 font-mono text-xs text-stone-900 focus:border-[#1C1B19] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {activeTab === "financial" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200/80 bg-[#FAF8F5] px-4 py-3 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-medium text-stone-700">
                        Line Items Sum:{" "}
                        <span className="font-mono font-semibold text-stone-900">
                          {formatMoney(liveMath.linesSum, currency)}
                        </span>
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Subtotal variance:{" "}
                        <span className="font-mono font-semibold text-stone-800">
                          {liveMath.subtotalDelta >= 0 ? "+" : ""}
                          {liveMath.subtotalDelta.toFixed(2)}
                        </span>{" "}
                        · Grand total variance:{" "}
                        <span className="font-mono font-semibold text-stone-800">
                          {liveMath.totalDelta >= 0 ? "+" : ""}
                          {liveMath.totalDelta.toFixed(2)}
                        </span>
                      </p>
                    </div>

                    {liveMath.hasDiscrepancy && !isApproved && (
                      <div className="flex flex-wrap items-center gap-2">
                        {Math.abs(liveMath.subtotalDelta) > 0.01 &&
                          lineItems.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setSubtotal(liveMath.linesSum.toFixed(2))
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-mono text-[11px] font-medium text-amber-950 transition hover:bg-amber-100"
                            >
                              <Calculator className="h-3.5 w-3.5" />
                              Match Subtotal ({liveMath.linesSum.toFixed(2)})
                            </button>
                          )}
                        {Math.abs(liveMath.totalDelta) > 0.01 &&
                          liveMath.expectedTotal !== null && (
                            <button
                              type="button"
                              onClick={() =>
                                setTotalAmount(
                                  liveMath.expectedTotal!.toFixed(2)
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-mono text-[11px] font-medium text-amber-950 transition hover:bg-amber-100"
                            >
                              <Calculator className="h-3.5 w-3.5" />
                              Match Total ({liveMath.expectedTotal.toFixed(2)})
                            </button>
                          )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-stone-200/80 bg-[#FAF8F5]/60 p-3.5">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-stone-700">
                          Subtotal
                        </label>
                        {renderSourceBadge("subtotal")}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-stone-500">
                          {currency}
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          value={subtotal}
                          onChange={(e) => setSubtotal(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-xs font-medium tabular-nums text-stone-900 focus:border-[#1C1B19] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-stone-200/80 bg-[#FAF8F5]/60 p-3.5">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-stone-700">
                          Tax Amount
                        </label>
                        {renderSourceBadge("tax_amount")}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-stone-500">
                          {currency}
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          value={taxAmount}
                          onChange={(e) => setTaxAmount(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-xs font-medium tabular-nums text-stone-900 focus:border-[#1C1B19] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-stone-200/80 bg-[#FAF8F5]/60 p-3.5">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-stone-700">
                          Discount Amount
                        </label>
                        {renderSourceBadge("discount_amount")}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-stone-500">
                          {currency}
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          value={discountAmount}
                          onChange={(e) => setDiscountAmount(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-mono text-xs font-medium tabular-nums text-stone-900 focus:border-[#1C1B19] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-stone-300 bg-white p-3.5 shadow-2xs">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-[#141413]">
                          Total Amount
                        </label>
                        {renderSourceBadge("total_amount")}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-stone-700">
                          {currency}
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          value={totalAmount}
                          onChange={(e) => setTotalAmount(e.target.value)}
                          className="w-full rounded-lg border border-stone-400 bg-[#FAF8F5] px-3 py-1.5 font-mono text-xs font-semibold tabular-nums text-[#141413] focus:border-[#1C1B19] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "line_items" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-mono text-xs text-stone-600">
                      {lineItems.length}{" "}
                      {lineItems.length === 1 ? "line item" : "line items"} ·
                      Computed total:{" "}
                      <span className="font-semibold text-stone-900">
                        {formatMoney(liveMath.linesSum, currency)}
                      </span>
                    </p>
                    {!isApproved && (
                      <button
                        type="button"
                        onClick={() =>
                          setLineItems((prev) => [
                            ...prev,
                            {
                              description: "",
                              quantity: 1,
                              unit_price: 0,
                              tax_rate: 0,
                              line_total: 0,
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-1.5 text-xs font-medium text-stone-800 transition hover:bg-stone-100"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Line Item
                      </button>
                    )}
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-stone-200/80">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-stone-200 bg-[#FAF8F5] text-[11px] font-semibold text-stone-600">
                          <th className="py-2.5 pr-2 pl-3">Description</th>
                          <th className="w-20 px-2 py-2.5">Qty</th>
                          <th className="w-28 px-2 py-2.5">Unit Price</th>
                          <th className="w-28 px-2 py-2.5">Line Total</th>
                          <th className="w-10 py-2.5 pr-3 pl-1 text-right">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 bg-white">
                        {lineItems.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="py-8 text-center text-stone-400"
                            >
                              No line items on this invoice. Click &ldquo;Add Line
                              Item&rdquo; to insert rows.
                            </td>
                          </tr>
                        ) : (
                          lineItems.map((item, idx) => (
                            <tr key={item.id || idx}>
                              <td className="py-2 pr-2 pl-3">
                                <input
                                  type="text"
                                  value={item.description}
                                  onChange={(e) =>
                                    updateLineItem(idx, {
                                      description: e.target.value,
                                    })
                                  }
                                  className="w-full rounded-md border border-stone-200 bg-[#FAF8F5] px-2.5 py-1.5 text-xs focus:border-[#1C1B19] focus:bg-white focus:outline-none"
                                />
                              </td>
                              <td className="px-2 py-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={item.quantity ?? ""}
                                  onChange={(e) =>
                                    updateLineItem(
                                      idx,
                                      { quantity: toNumOrNull(e.target.value) },
                                      true
                                    )
                                  }
                                  className="w-full rounded-md border border-stone-200 bg-[#FAF8F5] px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#1C1B19] focus:bg-white focus:outline-none"
                                />
                              </td>
                              <td className="px-2 py-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={item.unit_price ?? ""}
                                  onChange={(e) =>
                                    updateLineItem(
                                      idx,
                                      {
                                        unit_price: toNumOrNull(e.target.value),
                                      },
                                      true
                                    )
                                  }
                                  className="w-full rounded-md border border-stone-200 bg-[#FAF8F5] px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#1C1B19] focus:bg-white focus:outline-none"
                                />
                              </td>
                              <td className="px-2 py-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={item.line_total ?? ""}
                                  onChange={(e) =>
                                    updateLineItem(idx, {
                                      line_total: toNumOrNull(e.target.value),
                                    })
                                  }
                                  className="w-full rounded-md border border-stone-200 bg-[#FAF8F5] px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#1C1B19] focus:bg-white focus:outline-none"
                                />
                              </td>
                              <td className="py-2 pr-3 pl-1 text-right">
                                {!isApproved && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLineItems((prev) =>
                                        prev.filter((_, i) => i !== idx)
                                      )
                                    }
                                    className="rounded p-1 text-stone-400 transition hover:bg-red-50 hover:text-red-600"
                                    title="Delete line item"
                                    aria-label="Delete line item"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === "verification" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                    <div>
                      <h3 className="font-serif text-base font-semibold text-[#141413]">
                        Deterministic Verification Ledger
                      </h3>
                      <p className="text-xs text-stone-500">
                        Rule-based arithmetic, date sequence, grounding &
                        duplicate detection
                      </p>
                    </div>
                    <span className="rounded-full border border-stone-200 bg-[#FAF8F5] px-2.5 py-0.5 font-mono text-[11px] text-stone-700">
                      {invoice.verification_logs.length} checks
                    </span>
                  </div>

                  <VerificationLedgerList logs={invoice.verification_logs} />
                </div>
              )}

              {activeTab === "grounding" && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                    <div>
                      <h3 className="font-serif text-base font-semibold text-[#141413]">
                        Source Grounding Audit
                      </h3>
                      <p className="text-xs text-stone-500">
                        Verbatim source snippets matched against the extracted
                        document text
                      </p>
                    </div>
                    <span className="rounded-full border border-stone-200 bg-[#FAF8F5] px-2.5 py-0.5 font-mono text-[11px] font-medium text-stone-800">
                      {groundingStats.verifiedCount}/{groundingStats.totalCount}{" "}
                      fields grounded
                    </span>
                  </div>

                  {Object.keys(fieldSources).length === 0 ? (
                    <p className="py-8 text-center text-xs text-stone-500">
                      No field-level source quotes recorded for this invoice.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {Object.entries(fieldSources).map(([fieldKey, meta]) => (
                        <div
                          key={fieldKey}
                          className="rounded-xl border border-stone-200/80 bg-[#FAF8F5]/60 p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-stone-900">
                              {fieldKey}
                            </span>
                            {meta.verified ? (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                                <ShieldCheck className="h-3 w-3" /> Grounded
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
                                <AlertTriangle className="h-3 w-3" /> Unverified
                              </span>
                            )}
                          </div>
                          <p className="mt-2 rounded-lg border border-stone-200 bg-white px-3 py-2 font-mono text-xs text-stone-800">
                            {meta.source_quote
                              ? `"${meta.source_quote}"`
                              : "No verbatim source quote captured"}
                          </p>
                          {meta.warning && (
                            <p className="mt-1.5 text-[11px] font-medium text-amber-800">
                              {meta.warning}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Audit Decision & Sign-Off */}
          <section className="rounded-xl border border-stone-200/90 bg-white p-5 shadow-2xs">
            <h3 className="font-serif text-base font-semibold text-[#141413]">
              Audit Decision & Sign-Off
            </h3>

            <div className="mt-3">
              <label className="mb-1 block text-xs font-medium text-stone-700">
                Reviewer Audit Notes{" "}
                {isRejected && (
                  <span className="text-red-700">
                    (Required to reopen a Rejected invoice)
                  </span>
                )}
              </label>
              <textarea
                rows={2}
                value={reviewerNotes}
                onChange={(e) => setReviewerNotes(e.target.value)}
                readOnly={isApproved}
                placeholder="Add audit notes, reconciliation remarks, or rejection rationale..."
                className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-2 text-xs text-stone-900 focus:border-[#1C1B19] focus:bg-white focus:outline-none read-only:opacity-80"
              />
            </div>

            {criticalCount > 0 && !isApproved && (
              <div
                ref={overrideSectionRef}
                className="mt-4 rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-950"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Lock className="h-3.5 w-3.5 text-amber-800" />
                    Standard Approval Locked ({criticalCount} unresolved critical{" "}
                    {criticalCount === 1 ? "check" : "checks"})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowOverridePanel((v) => !v)}
                    className="font-mono text-[11px] font-semibold underline underline-offset-2 hover:text-amber-800"
                  >
                    {showOverridePanel
                      ? "Cancel Override"
                      : "Request Policy Override"}
                  </button>
                </div>

                {showOverridePanel && (
                  <div className="mt-3 space-y-2.5 border-t border-amber-200 pt-3">
                    <label className="block text-[11px] font-semibold">
                      Mandatory Override Reason (min 5 characters):
                    </label>
                    <input
                      type="text"
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Enter formal policy override justification..."
                      className="w-full rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs text-stone-900 focus:border-amber-700 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={
                        submitting || overrideReason.trim().length < 5
                      }
                      onClick={() => handleAction("approved", true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-800 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-amber-900 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submittingAction === "approve" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5" />
                      )}
                      Commit Critical Override & Approve
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-stone-100 pt-4">
              {!isApproved ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAction(undefined, false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 transition hover:bg-stone-50 disabled:opacity-50"
                >
                  {submittingAction === "save" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save & Re-Verify
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs text-stone-500">
                  <Lock className="h-3.5 w-3.5 text-emerald-700" />
                  Approved record locked
                </span>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {isApproved ? (
                  <button
                    type="button"
                    disabled
                    className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                    Approved
                  </button>
                ) : (
                  <>
                    {isRejected ? (
                      <button
                        type="button"
                        disabled={submitting || !reviewerNotes.trim()}
                        onClick={() => handleAction("needs_review", false)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-medium text-sky-950 transition hover:bg-sky-100 disabled:opacity-50"
                      >
                        {submittingAction === "reopen" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                        Reopen Invoice
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleAction("rejected", false)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-900 transition hover:bg-red-100 disabled:opacity-50"
                      >
                        {submittingAction === "reject" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        Reject
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={
                        submitting || isRejected || criticalCount > 0
                      }
                      onClick={() => handleAction("approved", false)}
                      title={
                        criticalCount > 0
                          ? "Resolve critical issues or use Request Policy Override"
                          : "Approve invoice"
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submittingAction === "approve" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      )}
                      Approve Invoice
                    </button>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* Invoice Audit History */}
          <InvoiceAuditHistory invoice={invoice} />
        </div>
      </div>

      <ApprovalBlockedModal
        open={blockedModal.open}
        title={blockedModal.title}
        message={blockedModal.message}
        failingChecks={blockedModal.failingChecks}
        onClose={() => setBlockedModal((prev) => ({ ...prev, open: false }))}
        onReviewInvoice={() => {
          setBlockedModal((prev) => ({ ...prev, open: false }));
          setActiveTab("verification");
        }}
        onRequestOverride={() => {
          setBlockedModal((prev) => ({ ...prev, open: false }));
          setShowOverridePanel(true);
          overrideSectionRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
        }}
      />

      <ConfirmActionModal
        open={deleteConfirmOpen}
        title="Delete Invoice Record"
        message={`Are you sure you want to permanently delete "${invoice.file_name}"? This removes the invoice record from the ledger.`}
        confirmLabel="Delete Invoice"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteConfirmOpen(false)}
      />

      <FriendlyNoticeModal
        open={noticeModal.open}
        title={noticeModal.title}
        message={noticeModal.message}
        severity={noticeModal.severity}
        onClose={() => setNoticeModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}

export default function InvoiceReviewPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-96 items-center justify-center gap-2.5 rounded-xl border border-stone-200 bg-white text-xs text-stone-500 shadow-2xs">
          <Loader2 className="h-4 w-4 animate-spin text-amber-700" />
          Loading invoice review workspace...
        </div>
      }
    >
      <InvoiceReviewContent />
    </Suspense>
  );
}