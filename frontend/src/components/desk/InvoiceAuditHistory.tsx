"use client";

import React from "react";
import {
  CheckCircle2,
  Clock,
  FileUp,
  Info,
  MessageSquareText,
  ShieldCheck,
} from "lucide-react";
import { InvoiceStatusBadge } from "@/components/StatusBadge";
import type { InvoiceDetail } from "@/types/invoice";

function formatTimestamp(ts: string | null | undefined): string {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function InvoiceAuditHistory({ invoice }: { invoice: InvoiceDetail }) {
  const latestLogTs =
    invoice.verification_logs && invoice.verification_logs.length > 0
      ? invoice.verification_logs[0]?.created_at
      : invoice.updated_at;

  return (
    <section className="rounded-xl border border-stone-200/90 bg-white p-5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
        <div>
          <h3 className="font-serif text-base font-semibold text-[#141413]">
            Invoice Audit History
          </h3>
          <p className="text-xs text-stone-500">
            Recorded lifecycle timestamps, verification state, and reviewer notes
          </p>
        </div>
        <InvoiceStatusBadge status={invoice.status} compact />
      </div>

      <div className="mt-4 space-y-3 text-xs">
        {/* 1. Upload / Ingestion */}
        <div className="flex items-start justify-between gap-3 rounded-lg border border-stone-200/80 bg-[#FAF8F5]/70 px-3.5 py-2.5">
          <div className="flex items-start gap-2.5">
            <FileUp className="mt-0.5 h-4 w-4 shrink-0 text-stone-600" />
            <div>
              <p className="font-semibold text-stone-900">Invoice Uploaded</p>
              <p className="mt-0.5 text-stone-600">
                Source file <span className="font-mono">{invoice.file_name}</span>{" "}
                ingested into workspace.
              </p>
            </div>
          </div>
          <span className="shrink-0 font-mono text-[11px] text-stone-500">
            {formatTimestamp(invoice.created_at)}
          </span>
        </div>

        {/* 2. Deterministic Verification */}
        <div className="flex items-start justify-between gap-3 rounded-lg border border-stone-200/80 bg-[#FAF8F5]/70 px-3.5 py-2.5">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold text-stone-900">
                Deterministic Verification ({invoice.verification_logs.length}{" "}
                {invoice.verification_logs.length === 1 ? "check" : "checks"})
              </p>
              <p className="mt-0.5 text-stone-600">
                Current ledger status:{" "}
                <span className="font-medium text-stone-800">
                  {invoice.status}
                </span>
                .
              </p>
            </div>
          </div>
          <span className="shrink-0 font-mono text-[11px] text-stone-500">
            {formatTimestamp(latestLogTs || invoice.updated_at)}
          </span>
        </div>

        {/* 3. Sign-Off / Review Timestamp (when recorded) */}
        {invoice.reviewed_at && (
          <div className="flex items-start justify-between gap-3 rounded-lg border border-stone-200/80 bg-[#FAF8F5]/70 px-3.5 py-2.5">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div>
                <p className="font-semibold text-stone-900">
                  Reviewer Decision Recorded
                </p>
                <p className="mt-0.5 text-stone-600">
                  Status set to{" "}
                  <span className="font-medium text-stone-800">
                    {invoice.status}
                  </span>
                  .
                </p>
              </div>
            </div>
            <span className="shrink-0 font-mono text-[11px] text-stone-500">
              {formatTimestamp(invoice.reviewed_at)}
            </span>
          </div>
        )}

        {/* 4. Reviewer Notes (when present) */}
        {invoice.reviewer_notes && (
          <div className="flex items-start gap-2.5 rounded-lg border border-stone-200/80 bg-white px-3.5 py-2.5">
            <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-stone-600" />
            <div className="min-w-0">
              <p className="font-semibold text-stone-900">
                Latest Reviewer Notes / Reason
              </p>
              <p className="mt-0.5 whitespace-pre-wrap leading-relaxed text-stone-700">
                {invoice.reviewer_notes}
              </p>
            </div>
          </div>
        )}

        {/* Honest Note on Unavailable Granular Event Stream */}
        <div className="flex items-start gap-2 rounded-lg border border-stone-200/70 bg-stone-50 px-3 py-2 text-[11px] text-stone-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-400" />
          <p className="leading-relaxed">
            Granular edit-by-edit and override action logs are not exposed by the
            current invoice detail endpoint; only timestamps, verification
            results, and reviewer notes returned by the API are shown above.
          </p>
        </div>

        <div className="flex items-center justify-end gap-1.5 pt-1 font-mono text-[10px] text-stone-400">
          <Clock className="h-3 w-3" />
          Last updated {formatTimestamp(invoice.updated_at)}
        </div>
      </div>
    </section>
  );
}