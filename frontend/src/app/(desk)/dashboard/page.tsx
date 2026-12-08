"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  X,
  XCircle,
} from "lucide-react";
import { FriendlyNoticeModal } from "@/components/AuditDialogs";
import { InvoiceStatusBadge } from "@/components/StatusBadge";
import { fetchInvoices, getFriendlyErrorSummary } from "@/lib/api";
import type { InvoiceSummary } from "@/types/invoice";

const STATUS_TABS = [
  "All",
  "Ready for Review",
  "Needs Attention",
  "Approved",
  "Rejected",
] as const;

function formatAmount(amount: number | null, currency: string): string {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return "—";
  }
  return `${currency || "USD"} ${Number(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(isoDate: string | null): string {
  if (!isoDate) return "—";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function isPastDue(dueDate: string | null, status: string): boolean {
  if (!dueDate) return false;
  const s = (status || "").toLowerCase();
  if (s === "approved" || s === "rejected") return false;
  const parsed = new Date(dueDate);
  if (Number.isNaN(parsed.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return parsed < today;
}

export default function DashboardPage() {
  const router = useRouter();
  const [invoices, setInvoices] = useState<InvoiceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<string>("All");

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

  const loadInvoices = useCallback(async (showSuccessPopup = false) => {
    setLoading(true);
    setErrorText(null);
    try {
      const list = await fetchInvoices();
      setInvoices(list);
      if (showSuccessPopup) {
        setNoticeModal({
          open: true,
          title: "Invoices Updated",
          message: `Synced ${list.length} ${
            list.length === 1 ? "invoice" : "invoices"
          } across your workspace.`,
          severity: "success",
        });
      }
    } catch (err) {
      const friendly = getFriendlyErrorSummary(err);
      setErrorText(friendly.message);
      setNoticeModal({
        open: true,
        title: friendly.title,
        message: friendly.message,
        severity: friendly.severity,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInvoices(false);
  }, [loadInvoices]);

  const counts = useMemo(() => {
    const normalize = (s: string) => (s || "").trim().toLowerCase();
    const ready = invoices.filter(
      (i) => normalize(i.status) === "ready for review"
    ).length;
    const attention = invoices.filter(
      (i) => normalize(i.status) === "needs attention"
    ).length;
    const approved = invoices.filter(
      (i) => normalize(i.status) === "approved"
    ).length;
    const rejected = invoices.filter(
      (i) => normalize(i.status) === "rejected"
    ).length;

    return {
      all: invoices.length,
      ready,
      attention,
      approved,
      rejected,
    };
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (
        activeTab !== "All" &&
        (inv.status || "").toLowerCase() !== activeTab.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (inv.vendor_name || "").toLowerCase().includes(q) ||
        (inv.invoice_number || "").toLowerCase().includes(q) ||
        (inv.file_name || "").toLowerCase().includes(q)
      );
    });
  }, [invoices, activeTab, searchQuery]);

  const statusItems = [
    {
      label: "Ready for Review",
      subtitle: "Awaiting human sign-off",
      count: counts.ready,
      icon: FileText,
      iconTone: "text-sky-700 bg-sky-50 border-sky-200/80",
      topAccent: "bg-sky-500/80",
      activeRing: "border-[#1C1B19] ring-2 ring-[#1C1B19]/10 bg-[#FAF8F5]",
    },
    {
      label: "Needs Attention",
      subtitle: "Flags or missing fields",
      count: counts.attention,
      icon: AlertCircle,
      iconTone: "text-amber-700 bg-amber-50 border-amber-200/80",
      topAccent: "bg-amber-500/80",
      activeRing: "border-[#1C1B19] ring-2 ring-[#1C1B19]/10 bg-[#FAF8F5]",
    },
    {
      label: "Approved",
      subtitle: "Cleared for settlement",
      count: counts.approved,
      icon: CheckCircle2,
      iconTone: "text-emerald-700 bg-emerald-50 border-emerald-200/80",
      topAccent: "bg-emerald-500/80",
      activeRing: "border-[#1C1B19] ring-2 ring-[#1C1B19]/10 bg-[#FAF8F5]",
    },
    {
      label: "Rejected",
      subtitle: "Declined or returned",
      count: counts.rejected,
      icon: XCircle,
      iconTone: "text-rose-700 bg-rose-50 border-rose-200/80",
      topAccent: "bg-rose-500/80",
      activeRing: "border-[#1C1B19] ring-2 ring-[#1C1B19]/10 bg-[#FAF8F5]",
    },
  ];

  const hasActiveFilters = activeTab !== "All" || searchQuery.trim().length > 0;

  return (
    <div className="space-y-6">
      {/* KPI Summary Cards */}
      <section
        aria-label="Invoice status summary"
        className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        {statusItems.map((item) => {
          const Icon = item.icon;
          const isSelected =
            activeTab.toLowerCase() === item.label.toLowerCase();

          return (
            <button
              key={item.label}
              type="button"
              onClick={() =>
                setActiveTab((prev) =>
                  prev.toLowerCase() === item.label.toLowerCase()
                    ? "All"
                    : item.label
                )
              }
              className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border p-4 text-left transition-all ${
                isSelected
                  ? item.activeRing
                  : "border-stone-200/90 bg-white shadow-2xs hover:-translate-y-0.5 hover:border-stone-300 hover:bg-[#FAF8F5]/60"
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute inset-x-0 top-0 h-0.5 ${item.topAccent}`}
              />

              <div className="flex w-full items-start justify-between gap-3">
                <div>
                  <p className="font-sans text-xs font-semibold tracking-tight text-stone-800">
                    {item.label}
                  </p>
                  <p className="mt-0.5 font-sans text-[11px] text-stone-500">
                    {item.subtitle}
                  </p>
                </div>
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${item.iconTone}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
              </div>

              <div className="mt-4 flex w-full items-baseline justify-between border-t border-stone-100 pt-3">
                <span className="font-mono text-2xl font-semibold tabular-nums tracking-tight text-[#141413]">
                  {loading ? "—" : item.count}
                </span>
                <span className="font-sans text-[11px] font-medium text-stone-400 transition group-hover:text-stone-700">
                  {isSelected ? "Filtering" : "Filter"} →
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* All Invoices Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h2 className="font-serif text-lg font-semibold text-[#141413]">
              All Invoices
            </h2>
            {!loading && (
              <span className="font-mono text-xs tabular-nums text-stone-500">
                ({filteredInvoices.length}
                {filteredInvoices.length !== invoices.length
                  ? ` of ${invoices.length}`
                  : ""}
                )
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab("All");
                  setSearchQuery("");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
              >
                <X className="h-3.5 w-3.5" />
                Clear filters
              </button>
            )}
            <button
              type="button"
              onClick={() => loadInvoices(true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 shadow-2xs transition hover:bg-stone-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
            <Link
              href="/add-invoice"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1B19] px-3.5 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-stone-800"
            >
              <Plus className="h-3.5 w-3.5 text-amber-300" />
              Add Invoice
            </Link>
          </div>
        </div>

        {/* Search + Filter Toolbar */}
        <div className="rounded-xl border border-stone-200/90 bg-white p-3 shadow-2xs">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            {/* Status Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {STATUS_TABS.map((tab) => {
                const active = activeTab === tab;
                const tabCount =
                  tab === "All"
                    ? counts.all
                    : tab === "Ready for Review"
                      ? counts.ready
                      : tab === "Needs Attention"
                        ? counts.attention
                        : tab === "Approved"
                          ? counts.approved
                          : counts.rejected;

                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? "border-[#1C1B19] bg-[#1C1B19] text-white shadow-2xs"
                        : "border-stone-200/80 bg-[#FAF8F5]/70 text-stone-700 hover:border-stone-300 hover:bg-[#FAF8F5]"
                    }`}
                  >
                    <span>{tab}</span>
                    {!loading && (
                      <span
                        className={`rounded px-1.5 py-0.2 font-mono text-[10px] tabular-nums ${
                          active
                            ? "bg-white/15 text-amber-200"
                            : "bg-stone-200/70 text-stone-600"
                        }`}
                      >
                        {tabCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Search Input */}
            <div className="relative w-full md:w-72">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-stone-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search vendor, invoice #, or file..."
                className="w-full rounded-lg border border-stone-200 bg-[#FAF8F5]/50 py-1.5 pr-8 pl-8.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-stone-800 focus:bg-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery("")}
                  className="absolute top-2 right-2.5 text-stone-400 hover:text-stone-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Invoices Table Card */}
        <div className="overflow-hidden rounded-xl border border-stone-200/90 bg-white shadow-2xs">
          {loading ? (
            <div className="flex items-center justify-center gap-2.5 py-16 text-xs text-stone-500">
              <Loader2 className="h-4 w-4 animate-spin text-amber-700" />
              Loading invoices...
            </div>
          ) : errorText ? (
            <div className="p-10 text-center">
              <p className="text-xs font-medium text-red-800">{errorText}</p>
              <button
                type="button"
                onClick={() => loadInvoices(false)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white hover:bg-stone-800"
              >
                Try Again
              </button>
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="p-12 text-center">
              <FileText className="mx-auto h-9 w-9 text-stone-300" />
              <h3 className="mt-3 font-serif text-base font-medium text-stone-800">
                {invoices.length === 0
                  ? "No invoices yet"
                  : "No matching invoices"}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-stone-500">
                {invoices.length === 0
                  ? "Upload your first vendor invoice to begin review and approval."
                  : "Adjust your search term or select a different status filter."}
              </p>
              {invoices.length === 0 && (
                <Link
                  href="/add-invoice"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white hover:bg-stone-800"
                >
                  <Plus className="h-3.5 w-3.5 text-amber-300" />
                  Add Invoice
                </Link>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200/80 bg-[#FAF8F5] text-[11px] font-semibold tracking-wide text-stone-600 uppercase">
                    <th className="py-3 pr-4 pl-5">Vendor / Invoice</th>
                    <th className="px-4 py-3">Invoice #</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="py-3 pr-5 pl-4">Due Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredInvoices.map((inv) => {
                    const overdue = isPastDue(inv.due_date, inv.status);
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => router.push(`/invoices/${inv.id}`)}
                        className="group cursor-pointer transition hover:bg-[#FAF8F5]"
                      >
                        <td className="py-3.5 pr-4 pl-5">
                          <p className="font-semibold text-[#141413] group-hover:underline">
                            {inv.vendor_name || inv.file_name}
                          </p>
                          {inv.vendor_name && (
                            <p className="mt-0.5 truncate font-mono text-[10px] text-stone-400">
                              {inv.file_name}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-stone-700">
                          {inv.invoice_number || "—"}
                        </td>
                        <td className="px-4 py-3.5 font-mono font-medium tabular-nums text-stone-900">
                          {formatAmount(inv.total_amount, inv.currency)}
                        </td>
                        <td className="px-4 py-3.5 text-stone-600">
                          {formatDate(inv.invoice_date)}
                        </td>
                        <td className="px-4 py-3.5">
                          <InvoiceStatusBadge status={inv.status} />
                        </td>
                        <td className="py-3.5 pr-5 pl-4">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={
                                  overdue
                                    ? "font-medium text-amber-800"
                                    : "text-stone-600"
                                }
                              >
                                {formatDate(inv.due_date)}
                              </span>
                              {overdue && (
                                <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-900">
                                  Overdue
                                </span>
                              )}
                            </div>
                            <ChevronRight className="h-4 w-4 text-stone-400 transition group-hover:translate-x-0.5 group-hover:text-stone-800" />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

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
