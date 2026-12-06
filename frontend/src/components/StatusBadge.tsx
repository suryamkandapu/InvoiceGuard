import type { CheckSeverity, InvoiceStatus } from "@/types/invoice";

export function InvoiceStatusBadge({
  status,
  compact = false,
}: {
  status: InvoiceStatus;
  compact?: boolean;
}) {
  const normalized = (status || "").toLowerCase();

  let styles =
    "border-stone-300/90 bg-stone-100/90 text-stone-700 ring-stone-200/60";
  let dot = "bg-stone-500";
  let pulse = false;

  if (normalized === "approved") {
    styles =
      "border-emerald-300/90 bg-emerald-50/90 text-emerald-900 ring-emerald-200/60";
    dot = "bg-emerald-600";
  } else if (normalized === "needs attention") {
    styles =
      "border-amber-300/90 bg-amber-50/95 text-amber-950 ring-amber-200/70";
    dot = "bg-amber-600";
    pulse = true;
  } else if (normalized === "potential duplicate") {
    styles =
      "border-rose-300/90 bg-rose-50/95 text-rose-950 ring-rose-200/70";
    dot = "bg-rose-600";
    pulse = true;
  } else if (normalized === "rejected") {
    styles =
      "border-red-300/90 bg-red-50/90 text-red-900 ring-red-200/60";
    dot = "bg-red-600";
  } else if (normalized === "ready for review") {
    styles =
      "border-sky-300/90 bg-sky-50/90 text-sky-950 ring-sky-200/60";
    dot = "bg-sky-600";
  } else if (normalized === "processing") {
    styles =
      "border-violet-300/90 bg-violet-50/90 text-violet-950 ring-violet-200/60";
    dot = "bg-violet-600";
    pulse = true;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border ring-1 ring-inset font-medium tracking-wide uppercase ${
        compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-[11px]"
      } ${styles}`}
    >
      <span className="relative flex h-1.5 w-1.5">
        {pulse && (
          <span
            className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-65 ${dot}`}
          />
        )}
        <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${dot}`} />
      </span>
      {status}
    </span>
  );
}

export function SeverityPill({ severity }: { severity: CheckSeverity }) {
  const s = (severity || "").toLowerCase();
  if (s === "critical" || s === "fail") {
    return (
      <span className="inline-flex shrink-0 items-center rounded border border-red-300 bg-red-50 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase text-red-800 shadow-2xs">
        Critical
      </span>
    );
  }
  if (s === "warning") {
    return (
      <span className="inline-flex shrink-0 items-center rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase text-amber-800 shadow-2xs">
        Warning
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase text-emerald-800 shadow-2xs">
      Pass
    </span>
  );
}