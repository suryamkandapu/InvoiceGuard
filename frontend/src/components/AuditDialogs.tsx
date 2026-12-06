"use client";

import React, { useEffect, useRef } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CopyCheck,
  FileWarning,
  ShieldAlert,
  X,
} from "lucide-react";
import type {
  DuplicateInvoiceInfo,
  FailingCheckItem,
} from "@/types/invoice";
import { InvoiceStatusBadge } from "./StatusBadge";

interface BaseModalProps {
  open: boolean;
  onClose: () => void;
  titleId: string;
  descId: string;
  children: React.ReactNode;
}

function EditorialModalShell({
  open,
  onClose,
  titleId,
  descId,
  children,
}: BaseModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      prevFocused?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-stone-300 bg-[#FAF8F5] text-[#141413] shadow-2xl focus:outline-none"
      >
        {children}
      </div>
    </div>
  );
}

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

  const formattedAmount =
    existingInvoice.total_amount !== null &&
    Number.isFinite(existingInvoice.total_amount)
      ? `${existingInvoice.currency || "USD"} ${Number(
          existingInvoice.total_amount
        ).toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`
      : "—";

  const matchLabel =
    existingInvoice.match_type === "file_hash"
      ? "Identical File Hash (SHA-256)"
      : "Matching Vendor & Invoice Number";

  return (
    <EditorialModalShell
      open={open}
      onClose={onClose}
      titleId="dup-modal-title"
      descId="dup-modal-desc"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-4 border-b border-amber-200/80 bg-amber-50/90 px-6 py-4.5">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-amber-100 text-amber-800">
            <CopyCheck className="h-5 w-5" />
          </div>
          <div>
            <span className="inline-block rounded bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-900">
              Duplicate Prevention · {matchLabel}
            </span>
            <h3
              id="dup-modal-title"
              className="mt-1 font-serif text-xl font-semibold tracking-tight text-[#141413]"
            >
              Invoice Already Exists
            </h3>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="rounded-lg p-1.5 text-stone-500 transition hover:bg-amber-200/60 hover:text-stone-900"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="space-y-4 px-6 py-5">
        <p id="dup-modal-desc" className="text-xs leading-relaxed text-stone-700">
          {summaryMessage ||
            "This invoice appears to have already been uploaded to InvoiceGuard. No duplicate record or file copy was created."}
        </p>

        <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-2xs">
          <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider text-stone-400">
                Existing Audit Record
              </p>
              <p className="mt-0.5 truncate font-serif text-base font-semibold text-[#141413]">
                {existingInvoice.vendor_name || "Unidentified Vendor"}
              </p>
            </div>
            <InvoiceStatusBadge status={existingInvoice.status} />
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
            <div>
              <dt className="text-[11px] text-stone-500">Invoice Number</dt>
              <dd className="mt-0.5 font-mono font-semibold text-stone-900">
                {existingInvoice.invoice_number || "N/A"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-stone-500">Invoice Amount</dt>
              <dd className="mt-0.5 font-mono font-semibold tabular-nums text-stone-900">
                {formattedAmount}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-stone-500">Invoice Date</dt>
              <dd className="mt-0.5 font-mono text-stone-800">
                {existingInvoice.invoice_date || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-stone-500">Stored File</dt>
              <dd className="mt-0.5 truncate font-mono text-stone-700">
                {existingInvoice.file_name || "—"}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-stone-200 bg-white px-6 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
        >
          Close
        </button>
        <button
          type="button"
          onClick={() => onViewExisting(existingInvoice.id)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-stone-800"
        >
          View Existing Invoice
          <ArrowUpRight className="h-3.5 w-3.5 text-amber-400" />
        </button>
      </div>
    </EditorialModalShell>
  );
}

interface ApprovalBlockedModalProps {
  open: boolean;
  title?: string;
  message: string;
  failingChecks: FailingCheckItem[];
  onClose: () => void;
  onReviewInvoice: (firstCheckName?: string) => void;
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
    <EditorialModalShell
      open={open}
      onClose={onClose}
      titleId="approval-blocked-title"
      descId="approval-blocked-desc"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-4 border-b border-red-200/80 bg-red-50/90 px-6 py-4.5">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-red-300 bg-red-100 text-red-800">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <span className="inline-block rounded bg-red-100 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-red-900">
              Deterministic Audit Guardrail
            </span>
            <h3
              id="approval-blocked-title"
              className="mt-1 font-serif text-xl font-semibold tracking-tight text-[#141413]"
            >
              {title}
            </h3>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="rounded-lg p-1.5 text-stone-500 transition hover:bg-red-200/60 hover:text-stone-900"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="space-y-4 px-6 py-5">
        <p
          id="approval-blocked-desc"
          className="text-xs leading-relaxed text-stone-700"
        >
          {message}
        </p>

        {failingChecks.length > 0 && (
          <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
            {failingChecks.map((chk) => {
              const diffVal = chk.details?.difference;
              return (
                <div
                  key={chk.check_name}
                  className="rounded-xl border border-red-200/90 bg-white p-3.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#141413]">
                      {chk.title}
                    </span>
                    <span className="rounded bg-red-50 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-red-800">
                      {chk.severity || "Critical"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-stone-600">
                    {chk.message}
                  </p>
                  {diffVal !== undefined && diffVal !== null && (
                    <p className="mt-1 font-mono text-[11px] font-medium text-red-800">
                      Difference: {String(diffVal)}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-stone-200 bg-white px-6 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
        >
          Cancel
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRequestOverride}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-950 transition hover:bg-amber-100"
          >
            <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
            Request Policy Override
          </button>

          <button
            type="button"
            onClick={() => onReviewInvoice(failingChecks[0]?.check_name)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-stone-800"
          >
            Review Invoice
          </button>
        </div>
      </div>
    </EditorialModalShell>
  );
}

interface FriendlyNoticeModalProps {
  open: boolean;
  title: string;
  message: string;
  severity?: "warning" | "error";
  onClose: () => void;
}

export function FriendlyNoticeModal({
  open,
  title,
  message,
  severity = "warning",
  onClose,
}: FriendlyNoticeModalProps) {
  if (!open) return null;

  const isError = severity === "error";

  return (
    <EditorialModalShell
      open={open}
      onClose={onClose}
      titleId="notice-modal-title"
      descId="notice-modal-desc"
    >
      <div
        className={`flex items-start justify-between gap-4 border-b px-6 py-4.5 ${
          isError
            ? "border-red-200/80 bg-red-50/90"
            : "border-amber-200/80 bg-amber-50/90"
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
              isError
                ? "border-red-300 bg-red-100 text-red-800"
                : "border-amber-300 bg-amber-100 text-amber-800"
            }`}
          >
            <FileWarning className="h-5 w-5" />
          </div>
          <div>
            <h3
              id="notice-modal-title"
              className="mt-0.5 font-serif text-xl font-semibold tracking-tight text-[#141413]"
            >
              {title}
            </h3>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-200/60 hover:text-stone-900"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="px-6 py-5">
        <p id="notice-modal-desc" className="text-xs leading-relaxed text-stone-700">
          {message}
        </p>
      </div>

      <div className="flex justify-end border-t border-stone-200 bg-white px-6 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg bg-[#141413] px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-stone-800"
        >
          Understood
        </button>
      </div>
    </EditorialModalShell>
  );
}