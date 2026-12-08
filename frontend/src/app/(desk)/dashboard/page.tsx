"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Copy,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  XCircle,
} from "lucide-react";
import { FriendlyNoticeModal } from "@/components/AuditDialogs";
import { InvoiceStatusBadge } from "@/components/StatusBadge";
import { fetchInvoices, getFriendlyErrorSummary } from "@/lib/api";
import type { InvoiceSummary } from "@/types/invoice";

const STATUS_TABS = [
  "All",
  "Processing",
  "Ready for Review",
  "Needs Attention",
  "Potential Duplicate",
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
    return {
      processing: invoices.filter((i) => normalize(i.status) === "processing")
        .length,
      ready: invoices.filter((i) => normalize(i.status) === "ready for review")
        .length,
      attention: invoices.filter(
        (i) => normalize(i.status) === "needs attention"
      ).length,
      duplicate: invoices.filter(
        (i) => normalize(i.status) === "potential duplicate"
      ).length,
      approved: invoices.filter((i) => normalize(i.status) === "approved")
        .length,
      rejected: invoices.filter((i) => normalize(i.status) === "rejected")
        .length,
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
      label: "Processing",
      count: counts.processing,
      icon: Settings2,
      iconTone: "text-sky-700 bg-sky-50 border-sky-200",
    },
    {
      label: "Ready for Review",
      count: counts.ready,
      icon: FileText,
      iconTone: "text-amber-800 bg-amber-50 border-amber-200",
    },
    {
      label: "Needs Attention",
      count: counts.attention,
      icon: AlertCircle,
      iconTone: "text-amber-700 bg-amber-50 border-amber-200",
    },
    {
      label: "Potential Duplicate",
      count: counts.duplicate,
      icon: Copy,
      iconTone: "text-stone-700 bg-stone-100 border-stone-200",
    },
    {
      label: "Approved",
      count: counts.approved,
      icon: CheckCircle2,
      iconTone: "text-emerald-700 bg-emerald-50 border-emerald-200",
    },
    {
      label: "Rejected",
      count: counts.rejected,
      icon: XCircle,
      iconTone: "text-red-700 bg-red-50 border-red-200",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Unified Status Summary Strip */}
      <section
        aria-label="Invoice status summary"
        className="grid grid-cols-2 overflow-hidden rounded-xl border border-stone-200/90 bg-white shadow-2xs sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-stone-200/70"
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
              className={`flex flex-col items-start p-4 text-left transition ${
                isSelected
                  ? "bg-[#FAF8F5] ring-1 ring-inset ring-[#1C1B19]"
                  : "hover:bg-[#FAF8F5]/70"
              }`}
            >
              <div
                className={`flex h-7 w-7 items-center justify-center rounded-lg border ${item.iconTone}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>
              <span className="mt-3 font-mono text-2xl font-semibold tabular-nums text-[#141413]">
                {loading ? "—" : item.count}
              </span>
              <span className="mt-1 text-xs font-medium text-stone-600">
                {item.label}
              </span>
            </button>
          );
        })}
      </section>

      {/* All Invoices Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-lg font-semibold text-[#141413]">
            All Invoices
          </h2>

          <div className="flex items-center gap-2">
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

        {/* Search Bar */}
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-stone-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by vendor or invoice number..."
            className="w-full rounded-xl border border-stone-200/90 bg-white py-2.5 pr-4 pl-10 text-xs text-stone-900 shadow-2xs placeholder:text-stone-400 focus:border-stone-800 focus:outline-none"
          />
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-[#1C1B19] bg-[#1C1B19] text-white shadow-2xs"
                    : "border-stone-200/90 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50"
                }`}
              >
                {tab}
              </button>
            );
          })}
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
                  <tr className="border-b border-stone-200/80 bg-[#FAF8F5] text-[11px] font-semibold text-stone-600">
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