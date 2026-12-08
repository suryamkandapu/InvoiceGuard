"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { SeverityPill } from "@/components/StatusBadge";
import type { VerificationLog } from "@/types/invoice";

export function partitionVerificationLogs(logs: VerificationLog[]) {
  const critical: VerificationLog[] = [];
  const warnings: VerificationLog[] = [];
  const passed: VerificationLog[] = [];

  for (const log of logs || []) {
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

export function VerificationLedgerList({
  logs,
  defaultExpandPassed = false,
}: {
  logs: VerificationLog[];
  defaultExpandPassed?: boolean;
}) {
  const [passedOpen, setPassedOpen] = useState(defaultExpandPassed);
  const { critical, warnings, passed } = partitionVerificationLogs(logs);

  if (!logs || logs.length === 0) {
    return (
      <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-6 text-center text-xs text-stone-500">
        No deterministic verification checks recorded for this invoice.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {critical.length > 0 && (
        <div className="space-y-2">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-red-800">
            Critical Issues ({critical.length})
          </p>
          <div className="divide-y divide-red-200/80 overflow-hidden rounded-xl border border-red-200 bg-red-50/50">
            {critical.map((log) => (
              <div
                key={log.id || log.check_name}
                className="flex items-start justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-mono text-[11px] font-semibold text-red-950">
                    {log.check_name}
                  </p>
                  <p className="mt-0.5 leading-relaxed text-red-900">
                    {log.message}
                  </p>
                </div>
                <SeverityPill severity="critical" />
              </div>
            ))}
          </div>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="space-y-2">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-800">
            Warnings ({warnings.length})
          </p>
          <div className="divide-y divide-amber-200/80 overflow-hidden rounded-xl border border-amber-200 bg-amber-50/50">
            {warnings.map((log) => (
              <div
                key={log.id || log.check_name}
                className="flex items-start justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-mono text-[11px] font-semibold text-amber-950">
                    {log.check_name}
                  </p>
                  <p className="mt-0.5 leading-relaxed text-amber-900">
                    {log.message}
                  </p>
                </div>
                <SeverityPill severity="warning" />
              </div>
            ))}
          </div>
        </div>
      )}

      {passed.length > 0 && (
        <div className="rounded-xl border border-stone-200/90 bg-[#FAF8F5]">
          <button
            type="button"
            onClick={() => setPassedOpen((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-medium text-stone-700 transition hover:bg-stone-100/70"
          >
            <span className="inline-flex items-center gap-2">
              {passedOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-stone-500" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-stone-500" />
              )}
              <span>
                {passed.length} {passed.length === 1 ? "check" : "checks"}{" "}
                passed
              </span>
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-800">
              Verified
            </span>
          </button>

          {passedOpen && (
            <div className="divide-y divide-stone-200/70 border-t border-stone-200/80 bg-white">
              {passed.map((log) => (
                <div
                  key={log.id || log.check_name}
                  className="flex items-start justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] font-semibold text-stone-900">
                      {log.check_name}
                    </p>
                    <p className="mt-0.5 leading-relaxed text-stone-600">
                      {log.message}
                    </p>
                  </div>
                  <SeverityPill severity="pass" />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}