"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  ApiError,
  getFriendlyErrorSummary,
  submitInvoiceReview,
} from "@/lib/api";
import type {
  FailingCheckItem,
  HumanReviewPayload,
  InvoiceDetail,
  InvoiceLineItem,
} from "@/types/invoice";
import { ApprovalBlockedModal, FriendlyNoticeModal } from "./AuditDialogs";
import { InvoiceStatusBadge, SeverityPill } from "./StatusBadge";

interface AuditWorkspaceProps {
  invoice: InvoiceDetail;
  onUpdated: (updated: InvoiceDetail) => void;
  onDelete: (id: string) => void;
  onOpenPolicyCheck: (suggestedQuestion?: string) => void;
}

function toNumOrNull(val: string): number | null {
  if (val.trim() === "") return null;
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatMoney(amount: number | null, currency: string): string {
  if (amount === null || !Number.isFinite(amount)) return "—";
  return `${currency} ${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function AuditWorkspace({
  invoice,
  onUpdated,
  onDelete,
  onOpenPolicyCheck,
}: AuditWorkspaceProps) {
  const [docTab, setDocTab] = useState<"preview" | "grounding" | "ocr">(
    "preview"
  );
  const [copiedText, setCopiedText] = useState(false);

  // Refs for focusing relevant sections/fields from ApprovalBlockedModal
  const ledgerSectionRef = useRef<HTMLElement>(null);
  const overrideSectionRef = useRef<HTMLDivElement>(null);
  const totalInputRef = useRef<HTMLInputElement>(null);
  const subtotalInputRef = useRef<HTMLInputElement>(null);
  const dueDateInputRef = useRef<HTMLInputElement>(null);

  // Editable header fields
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
  const [reviewerNotes, setReviewerNotes] = useState("");
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([]);

  // Critical Override & Action States
  const [showOverridePanel, setShowOverridePanel] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [submittingAction, setSubmittingAction] = useState<
    "save" | "approve" | "reject" | "reopen" | null
  >(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Friendly Modal States (replaces raw red error banners)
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
    severity: "warning" | "error";
  }>({
    open: false,
    title: "",
    message: "",
    severity: "warning",
  });

  const submitting = submittingAction !== null;

  useEffect(() => {
    setVendorName(invoice.vendor_name ?? "");
    setVendorTaxId(invoice.vendor_tax_id ?? "");
    setInvoiceNumber(invoice.invoice_number ?? "");
    setPoNumber(invoice.purchase_order_number ?? "");
    setInvoiceDate(invoice.invoice_date ?? "");
    setDueDate(invoice.due_date ?? "");
    setCurrency(invoice.currency ?? "USD");
    setSubtotal(invoice.subtotal !== null ? String(invoice.subtotal) : "");
    setTaxAmount(invoice.tax_amount !== null ? String(invoice.tax_amount) : "");
    setDiscountAmount(
      invoice.discount_amount !== null
        ? invoice.discount_amount === 0
          ? "0.00"
          : String(invoice.discount_amount)
        : ""
    );
    setTotalAmount(
      invoice.total_amount !== null ? String(invoice.total_amount) : ""
    );
    setReviewerNotes(invoice.reviewer_notes ?? "");
    setLineItems(
      (invoice.line_items || []).map((item) => ({
        id: item.id,
        description: item.description ?? "",
        quantity: item.quantity ?? 1,
        unit_price: item.unit_price ?? 0,
        tax_rate: item.tax_rate ?? 0,
        line_total: item.line_total ?? 0,
      }))
    );
    setShowOverridePanel(false);
    setOverrideReason("");
    setBannerSuccess(null);
    setBlockedModal((prev) => ({ ...prev, open: false }));
    setNoticeModal((prev) => ({ ...prev, open: false }));
  }, [invoice]);

  const criticalChecks = useMemo(
    () =>
      (invoice.verification_logs || []).filter(
        (c) => (c.severity || "").toLowerCase() === "critical"
      ),
    [invoice.verification_logs]
  );

  // Live deterministic math reconciliation preview
  const liveMath = useMemo(() => {
    const linesSum = Number(
      lineItems
        .reduce((acc, item) => acc + (Number(item.line_total) || 0), 0)
        .toFixed(2)
    );
    const subVal = toNumOrNull(subtotal);
    const taxVal = toNumOrNull(taxAmount) ?? 0;
    const rawDisc = toNumOrNull(discountAmount);
    const discVal = rawDisc !== null ? Math.abs(rawDisc) : 0;
    const totVal = toNumOrNull(totalAmount);

    const subtotalDelta =
      lineItems.length > 0 && subVal !== null
        ? Number((subVal - linesSum).toFixed(2))
        : 0;

    const expectedTotal =
      subVal !== null ? Number((subVal + taxVal - discVal).toFixed(2)) : null;

    const totalDelta =
      expectedTotal !== null && totVal !== null
        ? Number((totVal - expectedTotal).toFixed(2))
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

  const fieldSources = invoice.extracted_json?.field_sources || {};
  const groundedEntries = Object.entries(fieldSources);
  const verifiedFieldCount = groundedEntries.filter(
    ([, m]) => m.verified
  ).length;

  const normalizedStatus = (invoice.status || "").trim().toLowerCase();
  const isRejected = normalizedStatus === "rejected";
  const isApproved = normalizedStatus === "approved";

  function buildPayload(
    targetStatus?: string,
    overrideCritical = false
  ): HumanReviewPayload {
    const parsedDiscount = toNumOrNull(discountAmount);
    return {
      vendor_name: vendorName || null,
      vendor_tax_id: vendorTaxId || null,
      invoice_number: invoiceNumber || null,
      purchase_order_number: poNumber || null,
      invoice_date: invoiceDate || null,
      due_date: dueDate || null,
      currency: currency || "USD",
      subtotal: toNumOrNull(subtotal),
      tax_amount: toNumOrNull(taxAmount),
      discount_amount:
        parsedDiscount !== null ? Math.abs(parsedDiscount) : null,
      total_amount: toNumOrNull(totalAmount),
      reviewer_notes: reviewerNotes.trim() || null,
      status: targetStatus,
      override_critical: overrideCritical,
      override_reason: overrideCritical ? overrideReason.trim() : null,
      line_items: lineItems.map((li) => ({
        description: li.description,
        quantity: li.quantity !== null ? Number(li.quantity) : null,
        unit_price: li.unit_price !== null ? Number(li.unit_price) : null,
        tax_rate: li.tax_rate !== null ? Number(li.tax_rate) : null,
        line_total: li.line_total !== null ? Number(li.line_total) : null,
      })),
    };
  }

  function handleReviewFromBlockedModal(firstCheckName?: string) {
    setBlockedModal((prev) => ({ ...prev, open: false }));
    setTimeout(() => {
      if (firstCheckName === "grand_total_math" && totalInputRef.current) {
        totalInputRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
        totalInputRef.current.focus();
      } else if (firstCheckName === "subtotal_math" && subtotalInputRef.current) {
        subtotalInputRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
        subtotalInputRef.current.focus();
      } else if (firstCheckName === "date_order" && dueDateInputRef.current) {
        dueDateInputRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
        dueDateInputRef.current.focus();
      } else {
        ledgerSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 60);
  }

  function handleRequestOverrideFromBlockedModal() {
    setBlockedModal((prev) => ({ ...prev, open: false }));
    setShowOverridePanel(true);
    setTimeout(() => {
      overrideSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
  }

  async function handleAction(
    targetStatus?: string,
    overrideCritical = false
  ) {
    if (submitting) return;
    if (targetStatus === "approved" && isApproved) return;

    const actionKey =
      targetStatus === "approved"
        ? "approve"
        : targetStatus === "rejected"
        ? "reject"
        : targetStatus === "needs_review"
        ? "reopen"
        : "save";

    setSubmittingAction(actionKey);
    setBannerSuccess(null);
    try {
      const updated = await submitInvoiceReview(
        invoice.id,
        buildPayload(targetStatus, overrideCritical)
      );
      onUpdated(updated);
      setShowOverridePanel(false);
      setBannerSuccess(
        targetStatus === "approved"
          ? overrideCritical
            ? "Critical override logged to review_actions and invoice Approved."
            : "All deterministic checks passed — invoice Approved & audited."
          : targetStatus === "rejected"
          ? "Invoice marked Rejected and logged to audit trail."
          : targetStatus === "needs_review"
          ? "Invoice reopened to Ready for Review."
          : "Field edits saved and deterministic verification re-executed."
      );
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

  function renderSourceTag(fieldKey: string) {
    const meta = fieldSources[fieldKey];
    if (!meta) return null;
    if (meta.verified) {
      return (
        <span
          title={`Verified in document: "${meta.source_quote || ""}"`}
          className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-700"
        >
          <ShieldCheck className="h-2.5 w-2.5" /> Grounded
        </span>
      );
    }
    return (
      <span
        title={meta.warning || "Not matched verbatim in source text"}
        className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-700"
      >
        <AlertTriangle className="h-2.5 w-2.5" /> Unverified
      </span>
    );
  }

  const isPdf = (invoice.mime_type || "").toLowerCase().includes("pdf");

  return (
    <div className="flex flex-col gap-5">
      {/* Editorial Document Masthead */}
      <div className="rounded-xl border border-stone-200/90 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-serif text-2xl font-medium tracking-tight text-[#141413]">
                {invoice.vendor_name || "Unidentified Vendor"}
              </h2>
              <InvoiceStatusBadge status={invoice.status} />
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-stone-500">
              <span>{invoice.file_name}</span>
              <span className="text-stone-300">|</span>
              <span>INV #{invoice.invoice_number || "N/A"}</span>
              <span className="text-stone-300">|</span>
              <span>
                {verifiedFieldCount}/{groundedEntries.length} fields source-grounded
              </span>
              {invoice.reviewed_at && (
                <>
                  <span className="text-stone-300">|</span>
                  <span className="text-stone-600">
                    Last audited{" "}
                    {new Date(invoice.reviewed_at).toLocaleString()}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onOpenPolicyCheck(
                  `Verify payment terms, tax rules, and approved line-item rates for vendor "${
                    invoice.vendor_name || "Unknown"
                  }" on invoice ${
                    invoice.invoice_number || invoice.id.slice(0, 8)
                  } totaling ${formatMoney(
                    invoice.total_amount,
                    invoice.currency
                  )}.`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/90 bg-amber-50/70 px-3.5 py-2 text-xs font-medium text-amber-950 shadow-2xs transition hover:bg-amber-100/80"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-700" />
              Policy & Contract RAG Audit
            </button>

            <button
              type="button"
              onClick={() => onDelete(invoice.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-xs text-stone-500 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700"
              title="Delete invoice record"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Live Mathematical Reconciliation Bar */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 rounded-lg border border-stone-200/80 bg-[#FAF8F5] px-3.5 py-2.5 sm:grid-cols-3">
          <div className="flex items-center justify-between sm:justify-start sm:gap-3">
            <span className="text-[11px] font-medium text-stone-500">
              Line Items Sum
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-stone-900">
              {formatMoney(liveMath.linesSum, currency)}
            </span>
          </div>

          <div className="flex items-center justify-between sm:justify-center sm:gap-2">
            <span className="text-[11px] font-medium text-stone-500">
              Subtotal Variance
            </span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                Math.abs(liveMath.subtotalDelta) > 0.01
                  ? "bg-red-100 text-red-800"
                  : "bg-emerald-100/80 text-emerald-800"
              }`}
            >
              {liveMath.subtotalDelta >= 0 ? "+" : ""}
              {liveMath.subtotalDelta.toFixed(2)}
            </span>
          </div>

          <div className="flex items-center justify-between sm:justify-end sm:gap-2">
            <span className="text-[11px] font-medium text-stone-500">
              Grand Total Variance
            </span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                Math.abs(liveMath.totalDelta) > 0.01
                  ? "bg-red-100 text-red-800"
                  : "bg-emerald-100/80 text-emerald-800"
              }`}
            >
              {liveMath.totalDelta >= 0 ? "+" : ""}
              {liveMath.totalDelta.toFixed(2)}
            </span>
          </div>
        </div>
      </div>

      {/* Non-blocking Success Notification */}
      {bannerSuccess && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50/95 px-4 py-3 text-xs font-medium text-emerald-950 shadow-xs">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>{bannerSuccess}</span>
        </div>
      )}

      {/* Main Split-Pane Editorial Audit Desk */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* LEFT PANE: Source Document & Evidence (5 cols) */}
        <div className="flex flex-col overflow-hidden rounded-xl border border-stone-200/90 bg-white shadow-xs xl:col-span-5">
          <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50/90 px-3.5 py-2.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setDocTab("preview")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  docTab === "preview"
                    ? "bg-[#141413] text-white shadow-2xs"
                    : "text-stone-600 hover:bg-stone-200/70"
                }`}
              >
                Source Document
              </button>
              <button
                type="button"
                onClick={() => setDocTab("grounding")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  docTab === "grounding"
                    ? "bg-[#141413] text-white shadow-2xs"
                    : "text-stone-600 hover:bg-stone-200/70"
                }`}
              >
                Grounding ({verifiedFieldCount}/{groundedEntries.length})
              </button>
              <button
                type="button"
                onClick={() => setDocTab("ocr")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  docTab === "ocr"
                    ? "bg-[#141413] text-white shadow-2xs"
                    : "text-stone-600 hover:bg-stone-200/70"
                }`}
              >
                Raw OCR
              </button>
            </div>

            {invoice.file_url && (
              <a
                href={invoice.file_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-stone-600 transition hover:bg-stone-200/60 hover:text-[#141413]"
              >
                Pop out <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          <div className="h-[720px] overflow-auto bg-stone-100/70">
            {docTab === "preview" && (
              <>
                {invoice.file_url ? (
                  isPdf ? (
                    <iframe
                      src={invoice.file_url}
                      title={invoice.file_name}
                      className="h-full w-full border-0"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center p-4">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={invoice.file_url}
                        alt={invoice.file_name}
                        className="max-h-full max-w-full rounded-lg border border-stone-200 object-contain shadow-sm"
                      />
                    </div>
                  )
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-stone-500">
                    <FileText className="h-8 w-8 text-stone-400" />
                    <p className="text-xs">
                      Signed preview URL unavailable. Switch to{" "}
                      <strong>Raw OCR</strong> to inspect extracted source lines.
                    </p>
                  </div>
                )}
              </>
            )}

            {docTab === "grounding" && (
              <div className="space-y-2.5 p-4">
                <p className="rounded-lg border border-stone-200 bg-white p-2.5 text-[11px] leading-relaxed text-stone-600">
                  Anti-hallucination verification: every LLM-extracted attribute
                  is matched verbatim against the underlying OCR/PDF text layer.
                </p>
                {groundedEntries.map(([key, meta]) => (
                  <div
                    key={key}
                    className="rounded-lg border border-stone-200 bg-white p-3 shadow-2xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold text-stone-900">
                        {key}
                      </span>
                      {meta.verified ? (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                          VERIFIED IN SOURCE
                        </span>
                      ) : (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700">
                          UNVERIFIED
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 rounded border border-stone-100 bg-[#FAF8F5] px-2.5 py-1.5 font-mono text-[11px] text-stone-700">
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

            {docTab === "ocr" && (
              <div className="relative p-4">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(
                      invoice.extracted_json?.raw_text || ""
                    );
                    setCopiedText(true);
                    setTimeout(() => setCopiedText(false), 1800);
                  }}
                  className="mb-2.5 inline-flex items-center gap-1.5 rounded border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
                >
                  {copiedText ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-700" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy Extracted Text
                    </>
                  )}
                </button>
                <pre className="whitespace-pre-wrap rounded-lg border border-stone-200 bg-white p-3.5 font-mono text-xs leading-relaxed text-stone-800">
                  {invoice.extracted_json?.raw_text ||
                    "No raw text recorded."}
                </pre>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANE: Deterministic Verification + Audit Form (7 cols) */}
        <div className="flex flex-col gap-5 xl:col-span-7">
          {/* 1. Deterministic Verification Ledger */}
          <section
            ref={ledgerSectionRef}
            className="rounded-xl border border-stone-200/90 bg-white p-4.5 shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="font-serif text-base font-medium text-[#141413]">
                  Deterministic Verification Ledger
                </h3>
                <p className="text-[11px] text-stone-500">
                  Rule-based arithmetic, date sequence, grounding & duplicate
                  detection
                </p>
              </div>
              <span className="rounded-full border border-stone-200 bg-[#FAF8F5] px-2.5 py-0.5 font-mono text-[11px] text-stone-600">
                {invoice.verification_logs.length} checks
              </span>
            </div>

            <div className="mt-2.5 divide-y divide-stone-100">
              {invoice.verification_logs.map((log) => (
                <div
                  key={log.id || log.check_name}
                  className="flex items-start justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] font-semibold text-stone-900">
                      {log.check_name}
                    </p>
                    <p className="mt-0.5 leading-relaxed text-stone-600">
                      {log.message}
                    </p>
                  </div>
                  <SeverityPill severity={log.severity} />
                </div>
              ))}
            </div>
          </section>

          {/* 2. Editable Header & Financial Fields */}
          <section className="rounded-xl border border-stone-200/90 bg-white p-4.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
              <div>
                <h3 className="font-serif text-base font-medium text-[#141413]">
                  Extracted Ledger Fields
                </h3>
                <p className="text-[11px] text-stone-500">
                  Correct any OCR discrepancy below — saving re-runs all checks
                </p>
              </div>

              {liveMath.hasDiscrepancy && !isApproved && (
                <div className="flex items-center gap-1.5">
                  {Math.abs(liveMath.subtotalDelta) > 0.01 &&
                    lineItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSubtotal(liveMath.linesSum.toFixed(2))
                        }
                        className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 font-mono text-[10px] font-medium text-amber-900 hover:bg-amber-100"
                        title="Set Subtotal equal to computed sum of line items"
                      >
                        <Calculator className="h-3 w-3" />
                        Match Subtotal ({liveMath.linesSum.toFixed(2)})
                      </button>
                    )}
                  {Math.abs(liveMath.totalDelta) > 0.01 &&
                    liveMath.expectedTotal !== null && (
                      <button
                        type="button"
                        onClick={() =>
                          setTotalAmount(liveMath.expectedTotal!.toFixed(2))
                        }
                        className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 font-mono text-[10px] font-medium text-amber-900 hover:bg-amber-100"
                        title="Set Total equal to Subtotal + Tax - Discount"
                      >
                        <Calculator className="h-3 w-3" />
                        Match Total ({liveMath.expectedTotal.toFixed(2)})
                      </button>
                    )}
                </div>
              )}
            </div>

            <div className="mt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-medium text-stone-600">
                    Vendor Name
                  </label>
                  {renderSourceTag("vendor_name")}
                </div>
                <input
                  type="text"
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-1.5 text-xs text-stone-900 transition focus:border-stone-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-medium text-stone-600">
                    Vendor Tax ID / GSTIN
                  </label>
                  {renderSourceTag("vendor_tax_id")}
                </div>
                <input
                  type="text"
                  value={vendorTaxId}
                  onChange={(e) => setVendorTaxId(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-1.5 font-mono text-xs text-stone-900 transition focus:border-stone-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-medium text-stone-600">
                    Invoice Number
                  </label>
                  {renderSourceTag("invoice_number")}
                </div>
                <input
                  type="text"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-1.5 font-mono text-xs text-stone-900 transition focus:border-stone-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-medium text-stone-600">
                    PO Number
                  </label>
                  {renderSourceTag("purchase_order_number")}
                </div>
                <input
                  type="text"
                  value={poNumber}
                  onChange={(e) => setPoNumber(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-1.5 font-mono text-xs text-stone-900 transition focus:border-stone-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-medium text-stone-600">
                    Invoice Date
                  </label>
                  {renderSourceTag("invoice_date")}
                </div>
                <input
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-1.5 font-mono text-xs text-stone-900 transition focus:border-stone-900 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-medium text-stone-600">
                    Due Date
                  </label>
                  {renderSourceTag("due_date")}
                </div>
                <input
                  ref={dueDateInputRef}
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-1.5 font-mono text-xs text-stone-900 transition focus:border-stone-900 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {/* Monetary Summary Row */}
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-stone-100 pt-3.5 sm:grid-cols-5">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-stone-600">
                  Currency
                </label>
                <input
                  type="text"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-2.5 py-1.5 font-mono text-xs text-stone-900"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-medium text-stone-600">
                    Subtotal
                  </label>
                  {renderSourceTag("subtotal")}
                </div>
                <input
                  ref={subtotalInputRef}
                  type="number"
                  step="0.01"
                  value={subtotal}
                  onChange={(e) => setSubtotal(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-2.5 py-1.5 font-mono text-xs tabular-nums text-stone-900"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-medium text-stone-600">
                    Tax
                  </label>
                  {renderSourceTag("tax_amount")}
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={taxAmount}
                  onChange={(e) => setTaxAmount(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-2.5 py-1.5 font-mono text-xs tabular-nums text-stone-900"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-medium text-stone-600">
                    Discount
                  </label>
                  {renderSourceTag("discount_amount")}
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(e.target.value)}
                  className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-2.5 py-1.5 font-mono text-xs tabular-nums text-stone-900"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-stone-900">
                    Total
                  </label>
                  {renderSourceTag("total_amount")}
                </div>
                <input
                  ref={totalInputRef}
                  type="number"
                  step="0.01"
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                  className="w-full rounded-lg border border-stone-400 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums text-stone-900 shadow-2xs"
                />
              </div>
            </div>
          </section>

          {/* 3. Line Items Table */}
          <section className="rounded-xl border border-stone-200/90 bg-white p-4.5 shadow-xs">
            <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
              <div>
                <h3 className="font-serif text-base font-medium text-[#141413]">
                  Line Items
                </h3>
                <p className="font-mono text-[11px] text-stone-500">
                  {lineItems.length} rows · Computed total:{" "}
                  {formatMoney(liveMath.linesSum, currency)}
                </p>
              </div>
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
                  className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-medium text-stone-800 transition hover:bg-stone-100"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Line Item
                </button>
              )}
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                    <th className="pb-2 pr-2">Description</th>
                    <th className="w-20 pb-2 pr-2">Qty</th>
                    <th className="w-24 pb-2 pr-2">Unit Price</th>
                    <th className="w-24 pb-2 pr-2">Line Total</th>
                    <th className="w-8 pb-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {lineItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-5 text-center text-stone-400"
                      >
                        No line items extracted. Click &ldquo;Add Line Item&rdquo;
                        to enter rows manually.
                      </td>
                    </tr>
                  ) : (
                    lineItems.map((item, idx) => (
                      <tr key={item.id || idx} className="group">
                        <td className="py-1.5 pr-2">
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) =>
                              updateLineItem(idx, {
                                description: e.target.value,
                              })
                            }
                            className="w-full rounded-md border border-stone-200 bg-[#FAF8F5] px-2.5 py-1 text-xs focus:border-stone-800 focus:bg-white focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 pr-2">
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
                            className="w-full rounded-md border border-stone-200 bg-[#FAF8F5] px-2 py-1 font-mono text-xs tabular-nums focus:border-stone-800 focus:bg-white focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <input
                            type="number"
                            step="0.01"
                            value={item.unit_price ?? ""}
                            onChange={(e) =>
                              updateLineItem(
                                idx,
                                { unit_price: toNumOrNull(e.target.value) },
                                true
                              )
                            }
                            className="w-full rounded-md border border-stone-200 bg-[#FAF8F5] px-2 py-1 font-mono text-xs tabular-nums focus:border-stone-800 focus:bg-white focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <input
                            type="number"
                            step="0.01"
                            value={item.line_total ?? ""}
                            onChange={(e) =>
                              updateLineItem(idx, {
                                line_total: toNumOrNull(e.target.value),
                              })
                            }
                            className="w-full rounded-md border border-stone-200 bg-[#FAF8F5] px-2 py-1 font-mono text-xs tabular-nums focus:border-stone-800 focus:bg-white focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 text-right">
                          {!isApproved && (
                            <button
                              type="button"
                              onClick={() =>
                                setLineItems((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                              className="text-stone-400 transition hover:text-red-600"
                              title="Remove row"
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
          </section>

          {/* 4. Human-in-the-Loop Audit Decision & Sign-Off */}
          <section className="rounded-xl border border-stone-300/90 bg-white p-4.5 shadow-xs">
            <h3 className="font-serif text-base font-medium text-[#141413]">
              Audit Decision & Sign-Off
            </h3>

            <div className="mt-3">
              <label className="mb-1 block text-[11px] font-medium text-stone-600">
                Reviewer Audit Notes{" "}
                {isRejected && (
                  <span className="font-semibold text-red-700">
                    (Required to reopen a Rejected invoice)
                  </span>
                )}
              </label>
              <textarea
                rows={2}
                value={reviewerNotes}
                onChange={(e) => setReviewerNotes(e.target.value)}
                readOnly={isApproved}
                placeholder="Document field corrections, vendor confirmation, or rejection rationale..."
                className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-2 text-xs text-stone-900 focus:border-stone-900 focus:bg-white focus:outline-none read-only:cursor-default read-only:opacity-85"
              />
            </div>

            {/* Guardrail Callout when critical checks remain unresolved */}
            {criticalChecks.length > 0 && !isApproved && (
              <div
                ref={overrideSectionRef}
                className="mt-3.5 rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-950"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Lock className="h-3.5 w-3.5 text-amber-700" />
                    Standard Approval Locked ({criticalChecks.length}{" "}
                    unresolved critical{" "}
                    {criticalChecks.length === 1 ? "check" : "checks"})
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
                <p className="mt-1 text-[11px] leading-relaxed text-amber-900">
                  Resolve the flagged discrepancy and click{" "}
                  <strong>Save & Re-Verify</strong>, or record a formal policy
                  override below.
                </p>

                {showOverridePanel && (
                  <div className="mt-3 space-y-2.5 border-t border-amber-200/90 pt-3">
                    <label className="block text-[11px] font-semibold text-amber-950">
                      Mandatory Override Justification (min 5 characters —
                      permanently logged to review_actions):
                    </label>
                    <input
                      type="text"
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="e.g., Approved under CFO variance tolerance policy; vendor credit memo #CM-402 issued."
                      className="w-full rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs text-stone-900 focus:border-amber-700 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={
                        submitting || overrideReason.trim().length < 5
                      }
                      onClick={() => handleAction("approved", true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-800 px-3.5 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-amber-900 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submittingAction === "approve" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5" />
                      )}
                      {submittingAction === "approve"
                        ? "Committing Override..."
                        : "Commit Critical Override & Approve"}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Primary Action Controls */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-stone-100 pt-3.5">
              {isApproved ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-stone-500">
                  <Lock className="h-3.5 w-3.5 text-emerald-700" />
                  Approved ledger record — approval and rejection actions are locked.
                </span>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAction(undefined, false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 shadow-2xs transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submittingAction === "save" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  {submittingAction === "save"
                    ? "Saving..."
                    : "Save & Re-Verify"}
                </button>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {isApproved ? (
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 shadow-2xs"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                    Already Approved
                  </button>
                ) : (
                  <>
                    {isRejected ? (
                      <button
                        type="button"
                        disabled={submitting || !reviewerNotes.trim()}
                        onClick={() => handleAction("needs_review", false)}
                        title={
                          !reviewerNotes.trim()
                            ? "Enter reviewer audit notes above to reopen"
                            : "Reopen invoice for review"
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-medium text-sky-950 transition hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {submittingAction === "reopen" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                        {submittingAction === "reopen"
                          ? "Reopening..."
                          : "Reopen for Review"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleAction("rejected", false)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-900 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {submittingAction === "reject" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        {submittingAction === "reject"
                          ? "Rejecting..."
                          : "Reject"}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={submitting || isRejected}
                      onClick={() => handleAction("approved", false)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submittingAction === "approve" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      )}
                      {submittingAction === "approve"
                        ? "Approving..."
                        : "Approve Invoice"}
                    </button>
                  </>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Friendly Approval Blocked Modal */}
      <ApprovalBlockedModal
        open={blockedModal.open}
        title={blockedModal.title}
        message={blockedModal.message}
        failingChecks={blockedModal.failingChecks}
        onClose={() => setBlockedModal((prev) => ({ ...prev, open: false }))}
        onReviewInvoice={handleReviewFromBlockedModal}
        onRequestOverride={handleRequestOverrideFromBlockedModal}
      />

      {/* Friendly Validation / Error Notice Modal */}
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