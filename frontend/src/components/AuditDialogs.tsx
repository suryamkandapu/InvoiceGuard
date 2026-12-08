"use client";

import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileWarning,
  Lock,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { InvoiceStatusBadge, SeverityPill } from "@/components/StatusBadge";
import type { DuplicateInvoiceInfo, FailingCheckItem } from "@/types/invoice";

interface DuplicateInvoiceModalProps {
  open: boolean;
  existingInvoice: DuplicateInvoiceInfo | null;
  summaryMessage?: string;
  onClose: () => void;
  onViewExisting: (invoiceId: string) => void;
}

export function DuplicateInvoiceModal({
  open,
  existingInvoice,
  summaryMessage,
  onClose,
  onViewExisting,
}: DuplicateInvoiceModalProps) {
  if (!open || !existingInvoice) return null;

  const isFileHash = existingInvoice.match_type === "file_hash";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="duplicate-modal-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-stone-300 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-amber-200/80 bg-amber-50/90 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-white text-amber-700 shadow-2xs">
              <FileWarning className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="duplicate-modal-title"
                className="font-serif text-lg font-semibold text-[#141413]"
              >
                Duplicate Invoice Detected
              </h3>
              <p className="mt-0.5 text-xs text-amber-900">
                {isFileHash
                  ? "This exact file was already uploaded to InvoiceGuard."
                  : "An invoice with this vendor and invoice number already exists in the ledger."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-500 transition hover:bg-amber-100/80 hover:text-stone-900"
            aria-label="Close duplicate invoice notice"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          {summaryMessage && (
            <p className="leading-relaxed text-stone-700">{summaryMessage}</p>
          )}

          <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-4">
            <div className="flex items-center justify-between gap-2 border-b border-stone-200/80 pb-2.5">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                Existing Ledger Record
              </span>
              <InvoiceStatusBadge status={existingInvoice.status} compact />
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
              <div>
                <dt className="text-[11px] text-stone-500">Vendor</dt>
                <dd className="mt-0.5 font-semibold text-stone-900">
                  {existingInvoice.vendor_name || "Unidentified Vendor"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-stone-500">Invoice Number</dt>
                <dd className="mt-0.5 font-mono font-semibold text-stone-900">
                  {existingInvoice.invoice_number || "N/A"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-stone-500">Invoice Date</dt>
                <dd className="mt-0.5 font-mono text-stone-800">
                  {existingInvoice.invoice_date || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-stone-500">Total Amount</dt>
                <dd className="mt-0.5 font-mono font-semibold text-stone-900">
                  {existingInvoice.total_amount !== null
                    ? `${existingInvoice.currency} ${Number(
                        existingInvoice.total_amount
                      ).toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`
                    : "—"}
                </dd>
              </div>
              {existingInvoice.file_name && (
                <div className="col-span-2">
                  <dt className="text-[11px] text-stone-500">Source File</dt>
                  <dd className="mt-0.5 truncate font-mono text-[11px] text-stone-700">
                    {existingInvoice.file_name}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-stone-200 bg-stone-50/90 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => onViewExisting(existingInvoice.id)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-stone-800"
          >
            <ExternalLink className="h-3.5 w-3.5 text-amber-400" />
            View Existing Invoice
          </button>
        </div>
      </div>
    </div>
  );
}

interface ApprovalBlockedModalProps {
  open: boolean;
  title?: string;
  message: string;
  failingChecks: FailingCheckItem[];
  onClose: () => void;
  onReviewInvoice: () => void;
  onRequestOverride: () => void;
}

export function ApprovalBlockedModal({
  open,
  title = "Approval Blocked",
  message,
  failingChecks,
  onClose,
  onReviewInvoice,
  onRequestOverride,
}: ApprovalBlockedModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="approval-blocked-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-stone-300 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-red-200/80 bg-red-50/90 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-red-300 bg-white text-red-700 shadow-2xs">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="approval-blocked-title"
                className="font-serif text-lg font-semibold text-[#141413]"
              >
                {title}
              </h3>
              <p className="mt-0.5 text-xs text-red-900">
                Standard approval cannot proceed until critical checks pass or a
                policy override is logged.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-500 transition hover:bg-red-100/80 hover:text-stone-900"
            aria-label="Close approval blocked notice"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-5 text-xs">
          <p className="leading-relaxed text-stone-700">{message}</p>

          {failingChecks.length > 0 && (
            <div className="space-y-2">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                Unresolved Critical Checks ({failingChecks.length})
              </p>
              <div className="max-h-56 divide-y divide-stone-200/80 overflow-y-auto rounded-xl border border-stone-200 bg-[#FAF8F5]">
                {failingChecks.map((chk) => (
                  <div
                    key={chk.check_name}
                    className="flex items-start justify-between gap-3 p-3"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-stone-900">
                        {chk.title || chk.check_name}
                      </p>
                      <p className="mt-0.5 leading-relaxed text-stone-600">
                        {chk.message}
                      </p>
                    </div>
                    <SeverityPill severity={chk.severity || "critical"} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-200 bg-stone-50/90 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
          >
            Close
          </button>
          <button
            type="button"
            onClick={onReviewInvoice}
            className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-900 transition hover:bg-stone-100"
          >
            Review Invoice
          </button>
          <button
            type="button"
            onClick={onRequestOverride}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-800 px-3.5 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-amber-900"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Request Policy Override
          </button>
        </div>
      </div>
    </div>
  );
}

export type NoticeSeverity = "success" | "warning" | "error";

interface FriendlyNoticeModalProps {
  open: boolean;
  title: string;
  message: string;
  severity?: NoticeSeverity;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  onClose: () => void;
}

export function FriendlyNoticeModal({
  open,
  title,
  message,
  severity = "warning",
  primaryActionLabel,
  onPrimaryAction,
  onClose,
}: FriendlyNoticeModalProps) {
  if (!open) return null;

  const isSuccess = severity === "success";
  const isError = severity === "error";

  const headerTone = isSuccess
    ? "border-emerald-200 bg-emerald-50/90"
    : isError
    ? "border-red-200 bg-red-50/90"
    : "border-amber-200 bg-amber-50/90";

  const iconTone = isSuccess
    ? "border-emerald-300 text-emerald-700"
    : isError
    ? "border-red-300 text-red-700"
    : "border-amber-300 text-amber-700";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="friendly-notice-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-stone-300 bg-white shadow-2xl">
        <div
          className={`flex items-start justify-between gap-3 border-b px-5 py-4 ${headerTone}`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border bg-white shadow-2xs ${iconTone}`}
            >
              {isSuccess ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : isError ? (
                <XCircle className="h-5 w-5" />
              ) : (
                <AlertTriangle className="h-5 w-5" />
              )}
            </div>
            <div>
              <h3
                id="friendly-notice-title"
                className="font-serif text-base font-semibold text-[#141413]"
              >
                {title}
              </h3>
              <p className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-stone-500">
                {isSuccess
                  ? "Action Completed"
                  : isError
                  ? "System Notice"
                  : "Attention Required"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-500 transition hover:bg-black/5 hover:text-stone-900"
            aria-label="Close notice"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 text-xs leading-relaxed text-stone-700">
          {message}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3">
          {primaryActionLabel && onPrimaryAction && (
            <button
              type="button"
              onClick={onPrimaryAction}
              className="rounded-lg bg-[#141413] px-4 py-2 text-xs font-medium text-white transition hover:bg-stone-800"
            >
              {primaryActionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`rounded-lg px-4 py-2 text-xs font-medium transition ${
              primaryActionLabel && onPrimaryAction
                ? "border border-stone-300 bg-white text-stone-700 hover:bg-stone-100"
                : "bg-[#141413] text-white hover:bg-stone-800"
            }`}
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
}

interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmActionModal({
  open,
  title,
  message,
  confirmLabel = "Confirm Delete",
  busy = false,
  onConfirm,
  onClose,
}: ConfirmActionModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-stone-300 bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-amber-200/80 bg-amber-50/90 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-white text-amber-700 shadow-2xs">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="confirm-action-title"
                className="font-serif text-base font-semibold text-[#141413]"
              >
                {title}
              </h3>
              <p className="mt-0.5 text-[11px] text-amber-900">
                Please confirm before proceeding.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg p-1 text-stone-500 transition hover:bg-amber-100/80 hover:text-stone-900 disabled:opacity-50"
            aria-label="Close confirmation dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 text-xs leading-relaxed text-stone-700">
          {message}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-red-800 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {busy ? "Deleting..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}