"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CloudUpload,
  Copy,
  FileSearch,
  FileText,
  Loader2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  DuplicateInvoiceModal,
  FriendlyNoticeModal,
} from "@/components/AuditDialogs";
import { InvoiceStatusBadge, SeverityPill } from "@/components/StatusBadge";
import {
  ApiError,
  getFriendlyErrorSummary,
  uploadInvoiceFile,
} from "@/lib/api";
import type {
  DuplicateInvoiceInfo,
  InvoiceDetail,
  VerificationLog,
} from "@/types/invoice";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB backend limit
const ACCEPTED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

type UploadItemState = "uploading" | "completed" | "duplicate" | "error";

interface UploadResultItem {
  localId: string;
  fileName: string;
  fileSize: number;
  state: UploadItemState;
  invoice?: InvoiceDetail;
  duplicateInfo?: DuplicateInvoiceInfo;
  errorTitle?: string;
  errorMessage?: string;
}

function formatMoney(amount: number | null, currency: string): string {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return "Total pending";
  }
  return `${currency || "USD"} ${Number(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function classifyChecks(logs: VerificationLog[]) {
  const critical: VerificationLog[] = [];
  const warnings: VerificationLog[] = [];
  const passed: VerificationLog[] = [];

  for (const log of logs) {
    const sev = (log.severity || log.status || "").toLowerCase();
    if (sev === "critical" || sev === "fail") {
      critical.push(log);
    } else if (sev === "warning") {
      warnings.push(log);
    } else {
      passed.push(log);
    }
  }
  return { critical, warnings, passed };
}

function computeGroundingStats(invoice: InvoiceDetail): {
  groundedCount: number;
  totalFields: number;
} {
  const sources = invoice.extracted_json?.field_sources || {};
  const entries = Object.values(sources);
  const groundedCount = entries.filter((meta) => meta?.verified === true).length;
  return {
    groundedCount,
    totalFields: entries.length,
  };
}

function ResultCard({
  item,
  onInspectDuplicate,
}: {
  item: UploadResultItem;
  onInspectDuplicate: (dup: DuplicateInvoiceInfo, msg?: string) => void;
}) {
  const [passedExpanded, setPassedExpanded] = useState(false);

  if (item.state === "uploading") {
    return (
      <div className="flex items-center justify-between gap-4 rounded-xl border border-stone-200/90 bg-white p-5 shadow-2xs">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-[#FAF8F5] text-amber-700">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
          <div>
            <p className="font-serif text-base font-semibold text-[#141413]">
              {item.fileName}
            </p>
            <p className="mt-0.5 text-xs text-stone-500">
              Extracting invoice fields, grounding quotes & running verification...
            </p>
          </div>
        </div>
        <InvoiceStatusBadge status="Processing" />
      </div>
    );
  }

  if (item.state === "duplicate" && item.duplicateInfo) {
    const dup = item.duplicateInfo;
    return (
      <div className="rounded-xl border border-amber-300/90 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700">
              <Copy className="h-5 w-5" />
            </div>
            <div>
              <p className="font-serif text-base font-semibold uppercase tracking-tight text-[#141413]">
                {dup.vendor_name || item.fileName}
              </p>
              <p className="mt-0.5 font-mono text-xs text-stone-600">
                Invoice #{dup.invoice_number || "N/A"} ·{" "}
                {formatMoney(dup.total_amount, dup.currency)}
              </p>
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {item.errorMessage ||
                  "Duplicate invoice blocked — matching record already exists."}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-end gap-2.5">
            <InvoiceStatusBadge status="Potential Duplicate" />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onInspectDuplicate(dup, item.errorMessage)}
                className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-800 transition hover:bg-stone-50"
              >
                Details
              </button>
              <Link
                href={`/invoices/${dup.id}`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-stone-800"
              >
                Review Existing
                <ArrowRight className="h-3.5 w-3.5 text-amber-300" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (item.state === "error" || !item.invoice) {
    return (
      <div className="rounded-xl border border-red-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-700">
              <XCircle className="h-5 w-5" />
            </div>
            <div>
              <p className="font-serif text-base font-semibold text-[#141413]">
                {item.fileName}
              </p>
              <p className="mt-1 text-xs font-medium text-red-800">
                {item.errorTitle || "Upload Failed"}:{" "}
                {item.errorMessage || "Unable to process file."}
              </p>
            </div>
          </div>
          <InvoiceStatusBadge status="Rejected" />
        </div>
      </div>
    );
  }

  const inv = item.invoice;
  const { critical, warnings, passed } = classifyChecks(inv.verification_logs);
  const duplicateCheck = inv.verification_logs.find(
    (c) =>
      c.check_name === "fuzzy_duplicate_check" ||
      (c.check_name === "duplicate_check" &&
        (c.severity || "").toLowerCase() !== "pass")
  );
  const { groundedCount, totalFields } = computeGroundingStats(inv);

  return (
    <div className="rounded-xl border border-stone-200/90 bg-white p-5 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-[#FAF8F5] text-stone-700">
            <FileText className="h-5 w-5" />
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate font-serif text-base font-semibold uppercase tracking-tight text-[#141413]">
              {inv.vendor_name || inv.file_name}
            </p>
            <p className="mt-0.5 font-mono text-xs text-stone-600">
              Invoice #{inv.invoice_number || "N/A"} ·{" "}
              {formatMoney(inv.total_amount, inv.currency)}
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] text-stone-400">
              File: {inv.file_name}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
              {critical.length === 0 && warnings.length === 0 ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  All {inv.verification_logs.length} verification checks passed
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-medium text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  {critical.length > 0 && (
                    <span className="font-semibold text-red-700">
                      {critical.length} critical{" "}
                      {critical.length === 1 ? "issue" : "issues"}
                    </span>
                  )}
                  {critical.length > 0 && warnings.length > 0 && <span>·</span>}
                  {warnings.length > 0 && (
                    <span>
                      {warnings.length}{" "}
                      {warnings.length === 1 ? "warning" : "warnings"}
                    </span>
                  )}
                  <span>· {passed.length} passed</span>
                </span>
              )}

              <span className="text-stone-300">|</span>

              <span
                className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-medium ${
                  totalFields > 0 && groundedCount === totalFields
                    ? "text-emerald-800"
                    : "text-amber-800"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {groundedCount}/{totalFields} fields grounded
              </span>
            </div>

            {duplicateCheck && (
              <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
                <span className="font-semibold">Duplicate Notice: </span>
                {duplicateCheck.message}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2.5">
          <InvoiceStatusBadge status={inv.status} />
          <Link
            href={`/invoices/${inv.id}`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-stone-800"
          >
            Review Invoice
            <ArrowRight className="h-3.5 w-3.5 text-amber-300" />
          </Link>
        </div>
      </div>

      {inv.verification_logs.length > 0 && (
        <div className="mt-4 space-y-2 border-t border-stone-100 pt-3.5">
          {critical.map((chk) => (
            <div
              key={chk.id || chk.check_name}
              className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50/60 px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <span className="font-mono text-[11px] font-semibold text-red-950">
                  {chk.check_name}
                </span>
                <p className="mt-0.5 text-red-900">{chk.message}</p>
              </div>
              <SeverityPill severity="critical" />
            </div>
          ))}

          {warnings.map((chk) => (
            <div
              key={chk.id || chk.check_name}
              className="flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <span className="font-mono text-[11px] font-semibold text-amber-950">
                  {chk.check_name}
                </span>
                <p className="mt-0.5 text-amber-900">{chk.message}</p>
              </div>
              <SeverityPill severity="warning" />
            </div>
          ))}

          {passed.length > 0 && (
            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => setPassedExpanded((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 transition hover:text-stone-900"
              >
                {passedExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
                {passed.length} {passed.length === 1 ? "check" : "checks"}{" "}
                passed
              </button>

              {passedExpanded && (
                <div className="mt-2 divide-y divide-stone-100 rounded-lg border border-stone-200/80 bg-[#FAF8F5] px-3 py-1">
                  {passed.map((chk) => (
                    <div
                      key={chk.id || chk.check_name}
                      className="flex items-center justify-between gap-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-[11px] font-semibold text-stone-800">
                          {chk.check_name}
                        </span>
                        <span className="ml-2 text-stone-600">
                          {chk.message}
                        </span>
                      </div>
                      <SeverityPill severity="pass" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function AddInvoicePage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [results, setResults] = useState<UploadResultItem[]>([]);

  const [duplicateModal, setDuplicateModal] = useState<{
    open: boolean;
    existingInvoice: DuplicateInvoiceInfo | null;
    message?: string;
  }>({
    open: false,
    existingInvoice: null,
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

  const activeUploads = results.filter((r) => r.state === "uploading").length;

  async function processSingleFile(file: File) {
    const localId = `${file.name}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;

    if (file.size > MAX_UPLOAD_BYTES) {
      setResults((prev) => [
        {
          localId,
          fileName: file.name,
          fileSize: file.size,
          state: "error",
          errorTitle: "File Too Large",
          errorMessage: "Exceeds the maximum supported file size of 10 MB.",
        },
        ...prev,
      ]);
      setNoticeModal({
        open: true,
        title: "File Exceeds 10 MB Limit",
        message: `"${file.name}" is larger than the 10 MB maximum upload size.`,
        severity: "warning",
      });
      return;
    }

    const extOk = /\.(pdf|png|jpe?g|webp)$/i.test(file.name);
    if (!ACCEPTED_MIME_TYPES.has(file.type) && !extOk) {
      setResults((prev) => [
        {
          localId,
          fileName: file.name,
          fileSize: file.size,
          state: "error",
          errorTitle: "Unsupported File Format",
          errorMessage: "Supported formats are PDF, PNG, JPG, JPEG, and WEBP.",
        },
        ...prev,
      ]);
      setNoticeModal({
        open: true,
        title: "Unsupported File Format",
        message: `"${file.name}" is not a supported invoice format. Upload PDF, PNG, JPG, or WEBP files.`,
        severity: "warning",
      });
      return;
    }

    setResults((prev) => [
      {
        localId,
        fileName: file.name,
        fileSize: file.size,
        state: "uploading",
      },
      ...prev,
    ]);

    try {
      const created = await uploadInvoiceFile(file);
      setResults((prev) =>
        prev.map((item) =>
          item.localId === localId
            ? { ...item, state: "completed", invoice: created }
            : item
        )
      );
      setNoticeModal({
        open: true,
        title: "Invoice Processed",
        message: `"${created.file_name}" was extracted and verified (${created.status}).`,
        severity: "success",
      });
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status === 409 &&
        err.code === "DUPLICATE_INVOICE" &&
        err.existingInvoice
      ) {
        setResults((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  state: "duplicate",
                  duplicateInfo: err.existingInvoice,
                  errorMessage: err.detail,
                }
              : item
          )
        );
        setDuplicateModal({
          open: true,
          existingInvoice: err.existingInvoice,
          message: err.detail,
        });
      } else {
        const friendly = getFriendlyErrorSummary(err);
        setResults((prev) =>
          prev.map((item) =>
            item.localId === localId
              ? {
                  ...item,
                  state: "error",
                  errorTitle: friendly.title,
                  errorMessage: friendly.message,
                }
              : item
          )
        );
        setNoticeModal({
          open: true,
          title: friendly.title,
          message: `"${file.name}": ${friendly.message}`,
          severity: friendly.severity,
        });
      }
    }
  }

  async function handleFilesSelected(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    await Promise.allSettled(files.map((file) => processSingleFile(file)));
  }

  return (
    <div className="space-y-6">
      {/* Drag & Drop Upload Zone */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFilesSelected(e.dataTransfer.files);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition ${
          dragOver
            ? "border-[#1C1B19] bg-amber-50/60"
            : "border-stone-300 bg-white hover:border-stone-500 hover:bg-[#FAF8F5]/60"
        }`}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-stone-200 bg-[#FAF8F5] text-stone-700 shadow-2xs">
          {activeUploads > 0 ? (
            <Loader2 className="h-6 w-6 animate-spin text-amber-700" />
          ) : (
            <CloudUpload className="h-6 w-6" />
          )}
        </div>

        <p className="mt-4 font-serif text-base font-semibold text-[#141413]">
          {activeUploads > 0
            ? `Processing ${activeUploads} ${
                activeUploads === 1 ? "invoice" : "invoices"
              }...`
            : "Drag & drop files here, or click to upload"}
        </p>

        <p className="mt-1 text-xs text-stone-500">
          Supports PDF, PNG, JPG, JPEG, WEBP · Max 10 MB per file · Multiple
          files supported
        </p>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg,.webp"
          onChange={(e) => {
            handleFilesSelected(e.target.files);
            e.target.value = "";
          }}
          className="hidden"
        />
      </div>

      {/* Balanced Two-Column Guidance When No Files Have Been Uploaded Yet */}
      {results.length === 0 && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="rounded-xl border border-stone-200/90 bg-white p-5 shadow-2xs lg:col-span-7">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h2 className="font-serif text-base font-semibold text-[#141413]">
                What Happens After Upload
              </h2>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1 text-xs font-medium text-stone-700 transition hover:text-[#141413]"
              >
                View existing queue
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-stone-200/70 bg-[#FAF8F5]/70 p-3.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-800">
                  <FileSearch className="h-3.5 w-3.5" />
                </div>
                <p className="mt-3 text-xs font-semibold text-[#141413]">
                  1. Field Extraction
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-stone-600">
                  Reads vendor details, dates, amounts, and line items from your
                  invoice file.
                </p>
              </div>

              <div className="rounded-xl border border-stone-200/70 bg-[#FAF8F5]/70 p-3.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-800">
                  <ShieldCheck className="h-3.5 w-3.5" />
                </div>
                <p className="mt-3 text-xs font-semibold text-[#141413]">
                  2. Audit & Grounding
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-stone-600">
                  Checks duplicate records, line-item math, totals, and source
                  quote grounding.
                </p>
              </div>

              <div className="rounded-xl border border-stone-200/70 bg-[#FAF8F5]/70 p-3.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                </div>
                <p className="mt-3 text-xs font-semibold text-[#141413]">
                  3. Review & Sign-Off
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-stone-600">
                  Open any result card to edit fields, re-verify, approve, or
                  reject.
                </p>
              </div>
            </div>
          </section>

          <section className="flex flex-col justify-between rounded-xl border border-stone-200/90 bg-white p-5 shadow-2xs lg:col-span-5">
            <div>
              <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                <h2 className="font-serif text-base font-semibold text-[#141413]">
                  Audit Preparation Tips
                </h2>
                <Link
                  href="/policy"
                  className="inline-flex items-center gap-1 text-xs font-medium text-amber-900 transition hover:underline"
                >
                  <BookOpen className="h-3.5 w-3.5 text-amber-700" />
                  Policy KB
                </Link>
              </div>

              <ul className="mt-3.5 space-y-2.5 text-xs leading-relaxed text-stone-600">
                <li className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-stone-400" />
                  <span>
                    Upload clear PDFs or scans where invoice numbers, dates,
                    subtotals, and totals are legible.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-stone-400" />
                  <span>
                    Multiple files upload independently—if one file fails or is
                    a duplicate, the rest still process.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-stone-400" />
                  <span>
                    Index vendor contracts and rate cards under{" "}
                    <strong className="font-medium text-stone-800">
                      Policy
                    </strong>{" "}
                    before asking policy compliance questions.
                  </span>
                </li>
              </ul>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3 text-[11px] text-stone-500">
              <span>Accepted: PDF, PNG, JPG, JPEG, WEBP</span>
              <span className="font-mono">Max 10 MB</span>
            </div>
          </section>
        </div>
      )}

      {/* Processing Results */}
      {results.length > 0 && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-lg font-semibold text-[#141413]">
              Processing Results
            </h2>
            <span className="font-mono text-xs text-stone-500">
              {results.length} {results.length === 1 ? "file" : "files"}
            </span>
          </div>

          <div className="space-y-3">
            {results.map((item) => (
              <ResultCard
                key={item.localId}
                item={item}
                onInspectDuplicate={(dup, msg) =>
                  setDuplicateModal({
                    open: true,
                    existingInvoice: dup,
                    message: msg,
                  })
                }
              />
            ))}
          </div>
        </section>
      )}

      {/* Duplicate Invoice Pop-Up Modal */}
      <DuplicateInvoiceModal
        open={duplicateModal.open}
        existingInvoice={duplicateModal.existingInvoice}
        summaryMessage={duplicateModal.message}
        onClose={() =>
          setDuplicateModal({ open: false, existingInvoice: null })
        }
        onViewExisting={(id) => {
          setDuplicateModal({ open: false, existingInvoice: null });
          window.location.href = `/invoices/${id}`;
        }}
      />

      {/* Positive / Warning / Error Pop-Up Modal */}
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