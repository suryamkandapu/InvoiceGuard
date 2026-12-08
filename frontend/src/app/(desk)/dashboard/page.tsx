"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  X,
  XCircle,
} from "lucide-react";
import { FriendlyNoticeModal } from "@/components/AuditDialogs";
import { InvoiceStatusBadge } from "@/components/StatusBadge";
import {
  fetchInvoicesPaginated,
  getFriendlyErrorSummary,
  updateInvoicePaymentStatus,
} from "@/lib/api";
import type { InvoiceSummary } from "@/types/invoice";

const PAGE_LIMIT = 10;

type DashboardCategory =
  | "All"
  | "Ready for Review"
  | "Needs Attention"
  | "Approved"
  | "Rejected"
  | "Paid";

const FILTER_TABS: DashboardCategory[] = [
  "All",
  "Ready for Review",
  "Needs Attention",
  "Approved",
  "Rejected",
  "Paid",
];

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

function normalizePaymentStatus(val?: string): "paid" | "unpaid" {
  return (val || "unpaid").toLowerCase() === "paid" ? "paid" : "unpaid";
}

function PaymentStatusPill({ paymentStatus }: { paymentStatus?: string }) {
  const normalized = normalizePaymentStatus(paymentStatus);
  if (normalized === "paid") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-800">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
        Paid
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-stone-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-stone-700">
      <span className="h-1.5 w-1.5 rounded-full bg-stone-500" />
      Unpaid
    </span>
  );
}

function buildPageNumbers(
  current: number,
  totalPages: number
): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(totalPages - 1, current + 1);

  if (left > 2) pages.push("ellipsis");
  for (let p = left; p <= right; p += 1) pages.push(p);
  if (right < totalPages - 1) pages.push("ellipsis");
  pages.push(totalPages);
  return pages;
}

export default function DashboardPage() {
  const router = useRouter();
  const [invoices, setInvoices] = useState<InvoiceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<DashboardCategory>("All");
  const [page, setPage] = useState(1);

  const [pagination, setPagination] = useState({
    total: 0,
    totalPages: 1,
    hasNext: false,
    hasPrev: false,
  });

  const [counts, setCounts] = useState({
    all: 0,
    ready: 0,
    attention: 0,
    approved: 0,
    rejected: 0,
    paid: 0,
  });

  const [updatingId, setUpdatingId] = useState<string | null>(null);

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

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setSearchQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadDashboard = useCallback(
    async (showSuccessPopup = false) => {
      setLoading(true);
      setErrorText(null);
      try {
        const listParams =
          activeCategory === "Paid"
            ? {
                payment_status: "paid" as const,
                search: searchQuery || undefined,
                page,
                limit: PAGE_LIMIT,
              }
            : {
                status:
                  activeCategory === "All" ? undefined : activeCategory,
                search: searchQuery || undefined,
                page,
                limit: PAGE_LIMIT,
              };

        const [
          listRes,
          allRes,
          readyRes,
          attentionRes,
          approvedRes,
          rejectedRes,
          paidRes,
        ] = await Promise.all([
          fetchInvoicesPaginated(listParams),
          fetchInvoicesPaginated({ page: 1, limit: 1 }),
          fetchInvoicesPaginated({ status: "Ready for Review", page: 1, limit: 1 }),
          fetchInvoicesPaginated({ status: "Needs Attention", page: 1, limit: 1 }),
          fetchInvoicesPaginated({ status: "Approved", page: 1, limit: 1 }),
          fetchInvoicesPaginated({ status: "Rejected", page: 1, limit: 1 }),
          fetchInvoicesPaginated({ payment_status: "paid", page: 1, limit: 1 }),
        ]);

        setInvoices(listRes.items);
        setPagination({
          total: listRes.total,
          totalPages: listRes.total_pages,
          hasNext: listRes.has_next,
          hasPrev: listRes.has_prev,
        });
        setCounts({
          all: allRes.total,
          ready: readyRes.total,
          attention: attentionRes.total,
          approved: approvedRes.total,
          rejected: rejectedRes.total,
          paid: paidRes.total,
        });

        if (showSuccessPopup) {
          setNoticeModal({
            open: true,
            title: "Dashboard Synced",
            message: `Synced ${allRes.total} ${
              allRes.total === 1 ? "invoice" : "invoices"
            }.`,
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
    },
    [activeCategory, searchQuery, page]
  );

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  const handleSelectCategory = (nextCat: DashboardCategory) => {
    setPage(1);
    setActiveCategory((prev) =>
      prev === nextCat && nextCat !== "All" ? "All" : nextCat
    );
  };

  const handlePaymentAction = async (
    inv: InvoiceSummary,
    nextPaymentStatus: "paid" | "unpaid"
  ) => {
    const isApproved = (inv.status || "").toLowerCase() === "approved";
    if (nextPaymentStatus === "paid" && !isApproved) {
      setNoticeModal({
        open: true,
        title: "Approval Required",
        message: `Only Approved invoices can be marked as Paid. This invoice is currently "${inv.status}".`,
        severity: "warning",
      });
      return;
    }

    setUpdatingId(inv.id);
    try {
      await updateInvoicePaymentStatus(inv.id, nextPaymentStatus);
      if (invoices.length === 1 && page > 1) {
        setPage((prev) => Math.max(1, prev - 1));
      } else {
        await loadDashboard(false);
      }
    } catch (err) {
      const friendly = getFriendlyErrorSummary(err);
      setNoticeModal({
        open: true,
        title: friendly.title,
        message: friendly.message,
        severity: friendly.severity,
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const categoryCards: Array<{
    key: DashboardCategory;
    label: string;
    subtitle: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
    iconTone: string;
    topAccent: string;
  }> = [
    {
      key: "Ready for Review",
      label: "Ready for Review",
      subtitle: "Awaiting human sign-off",
      count: counts.ready,
      icon: FileText,
      iconTone: "text-sky-700 bg-sky-50 border-sky-200/80",
      topAccent: "bg-sky-500/80",
    },
    {
      key: "Needs Attention",
      label: "Needs Attention",
      subtitle: "Flags or missing fields",
      count: counts.attention,
      icon: AlertCircle,
      iconTone: "text-amber-700 bg-amber-50 border-amber-200/80",
      topAccent: "bg-amber-500/80",
    },
    {
      key: "Approved",
      label: "Approved",
      subtitle: "Verified & cleared",
      count: counts.approved,
      icon: CheckCircle2,
      iconTone: "text-emerald-700 bg-emerald-50 border-emerald-200/80",
      topAccent: "bg-emerald-500/80",
    },
    {
      key: "Rejected",
      label: "Rejected",
      subtitle: "Declined or returned",
      count: counts.rejected,
      icon: XCircle,
      iconTone: "text-rose-700 bg-rose-50 border-rose-200/80",
      topAccent: "bg-rose-500/80",
    },
    {
      key: "Paid",
      label: "Paid",
      subtitle: "Settled payments",
      count: counts.paid,
      icon: Banknote,
      iconTone: "text-teal-700 bg-teal-50 border-teal-200/80",
      topAccent: "bg-teal-600/80",
    },
  ];

  const getTabCount = (tab: DashboardCategory) => {
    switch (tab) {
      case "All":
        return counts.all;
      case "Ready for Review":
        return counts.ready;
      case "Needs Attention":
        return counts.attention;
      case "Approved":
        return counts.approved;
      case "Rejected":
        return counts.rejected;
      case "Paid":
        return counts.paid;
    }
  };

  const hasActiveFilters =
    activeCategory !== "All" || searchInput.trim().length > 0;
  const startIdx = (page - 1) * PAGE_LIMIT + 1;
  const endIdx = Math.min(pagination.total, page * PAGE_LIMIT);
  const pageItems = buildPageNumbers(page, pagination.totalPages);

  return (
    <div className="space-y-6">
      {/* Category Summary Cards (4 Review Statuses + Paid) */}
      <section
        aria-label="Invoice category summary"
        className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-5"
      >
        {categoryCards.map((item) => {
          const Icon = item.icon;
          const isSelected = activeCategory === item.key;

          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleSelectCategory(item.key)}
              className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border p-4 text-left transition-all ${
                isSelected
                  ? "border-[#1C1B19] bg-[#FAF8F5] ring-2 ring-[#1C1B19]/10"
                  : "border-stone-200/90 bg-white shadow-2xs hover:-translate-y-0.5 hover:border-stone-300 hover:bg-[#FAF8F5]/60"
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute inset-x-0 top-0 h-0.5 ${item.topAccent}`}
              />

              <div className="flex w-full items-start justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="truncate font-sans text-xs font-semibold tracking-tight text-stone-800">
                    {item.label}
                  </p>
                  <p className="mt-0.5 truncate font-sans text-[11px] text-stone-500">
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
                  {isSelected ? "Active" : "Filter"} →
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* Invoices Table Section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 className="font-serif text-lg font-semibold text-[#141413]">
              Invoices
            </h2>
            {!loading && (
              <span className="font-mono text-xs tabular-nums text-stone-500">
                ({pagination.total}{" "}
                {pagination.total === 1 ? "invoice" : "invoices"})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setPage(1);
                  setActiveCategory("All");
                  setSearchInput("");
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
              onClick={() => loadDashboard(true)}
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

        {/* Category Filter Tabs + Search */}
        <div className="rounded-xl border border-stone-200/90 bg-white p-3 shadow-2xs">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {FILTER_TABS.map((tab) => {
                const active = activeCategory === tab;
                const tabCount = getTabCount(tab);

                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setPage(1);
                      setActiveCategory(tab);
                    }}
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

            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-stone-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search vendor or invoice #..."
                className="w-full rounded-lg border border-stone-200 bg-[#FAF8F5]/50 py-1.5 pr-8 pl-8.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-stone-800 focus:bg-white focus:outline-none"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setPage(1);
                    setSearchInput("");
                    setSearchQuery("");
                  }}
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
                onClick={() => loadDashboard(false)}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white hover:bg-stone-800"
              >
                Try Again
              </button>
            </div>
          ) : invoices.length === 0 ? (
            <div className="p-12 text-center">
              <FileText className="mx-auto h-9 w-9 text-stone-300" />
              <h3 className="mt-3 font-serif text-base font-medium text-stone-800">
                {counts.all === 0
                  ? "No invoices yet"
                  : "No matching invoices"}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-stone-500">
                {counts.all === 0
                  ? "Upload your first vendor invoice to extract line items and run automated checks."
                  : "Try a different category, clear your search, or refresh."}
              </p>
              {counts.all === 0 && (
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
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200/80 bg-[#FAF8F5] text-[11px] font-semibold tracking-wide text-stone-600 uppercase">
                      <th className="py-3 pr-4 pl-5">Vendor / Invoice</th>
                      <th className="px-4 py-3">Invoice #</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Payment Status</th>
                      <th className="py-3 pr-5 pl-4">Due Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {invoices.map((inv) => {
                      const overdue = isPastDue(inv.due_date, inv.status);
                      const payStatus = normalizePaymentStatus(
                        inv.payment_status
                      );
                      const isApproved =
                        (inv.status || "").toLowerCase() === "approved";
                      const isBusy = updatingId === inv.id;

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
                          <td
                            className="px-4 py-3.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center gap-2">
                              <PaymentStatusPill
                                paymentStatus={inv.payment_status}
                              />
                              {payStatus === "paid" ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handlePaymentAction(inv, "unpaid")
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 transition hover:bg-stone-50 disabled:opacity-50"
                                >
                                  {isBusy ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <RotateCcw className="h-3 w-3" />
                                  )}
                                  Mark as Unpaid
                                </button>
                              ) : isApproved ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handlePaymentAction(inv, "paid")}
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-700/20 bg-emerald-700 px-2 py-1 text-[11px] font-medium text-white transition hover:bg-emerald-800 disabled:opacity-50"
                                >
                                  {isBusy && (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  )}
                                  Mark as Paid
                                </button>
                              ) : (
                                <span className="font-mono text-[10px] text-stone-400">
                                  Approve to pay
                                </span>
                              )}
                            </div>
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

              {/* Pagination Controls (10 per page) */}
              <div className="flex flex-col gap-3 border-t border-stone-200/80 bg-[#FAF8F5]/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
                  <span>
                    Showing{" "}
                    <span className="font-mono font-semibold tabular-nums text-[#141413]">
                      {startIdx}–{endIdx}
                    </span>{" "}
                    of{" "}
                    <span className="font-mono font-semibold tabular-nums text-[#141413]">
                      {pagination.total}
                    </span>
                  </span>
                  <span className="text-stone-300">•</span>
                  <span className="font-mono text-[11px] tabular-nums text-stone-500">
                    Page {page} of {pagination.totalPages}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={loading || !pagination.hasPrev}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 shadow-2xs transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Previous
                  </button>

                  {pageItems.map((item, idx) => {
                    if (item === "ellipsis") {
                      return (
                        <span
                          key={`ellipsis-${idx}`}
                          className="px-1.5 font-mono text-xs text-stone-400"
                        >
                          …
                        </span>
                      );
                    }
                    const isCurrent = item === page;
                    return (
                      <button
                        key={item}
                        type="button"
                        disabled={loading || isCurrent}
                        onClick={() => setPage(item)}
                        aria-current={isCurrent ? "page" : undefined}
                        className={`min-w-[2rem] rounded-lg border px-2.5 py-1.5 font-mono text-xs font-medium tabular-nums transition ${
                          isCurrent
                            ? "border-[#1C1B19] bg-[#1C1B19] text-white shadow-2xs"
                            : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                        }`}
                      >
                        {item}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    disabled={loading || !pagination.hasNext}
                    onClick={() => setPage((p) => p + 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 shadow-2xs transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </>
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