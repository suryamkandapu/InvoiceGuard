"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  FileCheck,
  FileWarning,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  UploadCloud,
} from "lucide-react";
import { AuditWorkspace } from "@/components/AuditWorkspace";
import { KnowledgeBaseDrawer } from "@/components/KnowledgeBaseDrawer";
import { InvoiceStatusBadge } from "@/components/StatusBadge";
import {
  ApiError,
  checkBackendHealth,
  deleteInvoiceById,
  fetchInvoiceDetail,
  fetchInvoices,
  uploadInvoiceFile,
} from "@/lib/api";
import type { InvoiceDetail, InvoiceSummary } from "@/types/invoice";

const STATUS_FILTERS = [
  "ALL",
  "Needs Attention",
  "Potential Duplicate",
  "Ready for Review",
  "Approved",
  "Rejected",
];

export default function EditorialAuditDeskPage() {
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [invoices, setInvoices] = useState<InvoiceSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<InvoiceDetail | null>(
    null
  );

  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Knowledge base drawer state
  const [ragOpen, setRagOpen] = useState(false);
  const [ragQuestion, setRagQuestion] = useState<string | undefined>(
    undefined
  );

  const loadListAndSelect = useCallback(
    async (preferredId?: string) => {
      setLoadingList(true);
      setGlobalError(null);
      try {
        const [healthy, list] = await Promise.all([
          checkBackendHealth(),
          fetchInvoices(),
        ]);
        setBackendOnline(healthy);
        setInvoices(list);

        const targetId =
          preferredId ||
          (selectedId && list.some((i) => i.id === selectedId)
            ? selectedId
            : list[0]?.id || null);

        setSelectedId(targetId);
        if (targetId) {
          setLoadingDetail(true);
          const detail = await fetchInvoiceDetail(targetId);
          setSelectedDetail(detail);
        } else {
          setSelectedDetail(null);
        }
      } catch (err) {
        setBackendOnline(false);
        setGlobalError(
          err instanceof ApiError
            ? err.detail
            : "Cannot connect to FastAPI backend at http://localhost:8000."
        );
      } finally {
        setLoadingList(false);
        setLoadingDetail(false);
      }
    },
    [selectedId]
  );

  useEffect(() => {
    loadListAndSelect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSelectInvoice(id: string) {
    setSelectedId(id);
    setLoadingDetail(true);
    setGlobalError(null);
    try {
      const detail = await fetchInvoiceDetail(id);
      setSelectedDetail(detail);
    } catch (err) {
      setGlobalError(
        err instanceof ApiError ? err.detail : "Failed to load invoice detail."
      );
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleFileUpload(file: File) {
    setUploading(true);
    setGlobalError(null);
    try {
      const created = await uploadInvoiceFile(file);
      const updatedList = await fetchInvoices();
      setInvoices(updatedList);
      setSelectedId(created.id);
      setSelectedDetail(created);
    } catch (err) {
      setGlobalError(
        err instanceof ApiError
          ? err.detail
          : "Invoice upload & extraction failed."
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteInvoice(id: string) {
    try {
      await deleteInvoiceById(id);
      const remaining = invoices.filter((i) => i.id !== id);
      setInvoices(remaining);
      const nextId = remaining[0]?.id || null;
      setSelectedId(nextId);
      if (nextId) {
        const detail = await fetchInvoiceDetail(nextId);
        setSelectedDetail(detail);
      } else {
        setSelectedDetail(null);
      }
    } catch (err) {
      setGlobalError(
        err instanceof ApiError ? err.detail : "Failed to delete invoice."
      );
    }
  }

  function handleInvoiceUpdated(updated: InvoiceDetail) {
    setSelectedDetail(updated);
    setInvoices((prev) =>
      prev.map((item) =>
        item.id === updated.id
          ? {
              ...item,
              vendor_name: updated.vendor_name,
              invoice_number: updated.invoice_number,
              total_amount: updated.total_amount,
              currency: updated.currency,
              status: updated.status,
              updated_at: updated.updated_at,
            }
          : item
      )
    );
  }

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      const matchesStatus =
        statusFilter === "ALL" || inv.status === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      return (
        (inv.vendor_name || "").toLowerCase().includes(q) ||
        (inv.invoice_number || "").toLowerCase().includes(q) ||
        (inv.file_name || "").toLowerCase().includes(q)
      );
    });
  }, [invoices, statusFilter, searchQuery]);

  const metrics = useMemo(() => {
    const attention = invoices.filter(
      (i) =>
        i.status === "Needs Attention" || i.status === "Potential Duplicate"
    ).length;
    const ready = invoices.filter(
      (i) => i.status === "Ready for Review"
    ).length;
    const approved = invoices.filter((i) => i.status === "Approved").length;
    return { total: invoices.length, attention, ready, approved };
  }, [invoices]);

  return (
    <div className="flex min-h-screen flex-col">
      {/* Editorial Masthead */}
      <header className="sticky top-0 z-30 border-b border-stone-200/90 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#141413] text-white shadow-xs">
              <ShieldCheck className="h-5 w-5 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="font-serif text-xl font-semibold tracking-tight text-[#141413]">
                  InvoiceGuard
                </h1>
                <span className="rounded border border-stone-200 bg-[#FAF8F5] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-stone-600">
                  Editorial Audit Desk
                </span>
              </div>
              <p className="text-xs text-stone-500">
                Source-grounded extraction · Deterministic ledger verification ·
                Audited sign-off
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Live API Connection Pill */}
            <div className="flex items-center gap-1.5 rounded-full border border-stone-200 bg-[#FAF8F5] px-3 py-1 font-mono text-[11px] text-stone-700">
              <span
                className={`h-2 w-2 rounded-full ${
                  backendOnline === true
                    ? "bg-emerald-500"
                    : backendOnline === false
                    ? "bg-red-500"
                    : "bg-stone-400"
                }`}
              />
              {backendOnline === true
                ? "FastAPI Connected"
                : backendOnline === false
                ? "Backend Offline"
                : "Checking API..."}
            </div>

            <button
              type="button"
              onClick={() => {
                setRagQuestion(undefined);
                setRagOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 shadow-2xs transition hover:bg-stone-100"
            >
              <BookOpen className="h-3.5 w-3.5 text-amber-800" />
              Policy Knowledge Base
            </button>

            <button
              type="button"
              onClick={() => loadListAndSelect()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-2 text-xs text-stone-700 transition hover:bg-stone-200/70"
              title="Refresh audit ledger"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-6 px-6 py-6">
        {globalError && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-900 shadow-2xs">
            {globalError}
          </div>
        )}

        {/* Top Strip: Dropzone + Ledger Telemetry */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFileUpload(f);
            }}
            className={`flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-dashed px-5 py-4 transition lg:col-span-5 ${
              dragOver
                ? "border-amber-700 bg-amber-50/80"
                : "border-stone-300 bg-white hover:border-stone-500 shadow-2xs"
            }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-[#FAF8F5] text-stone-800">
                {uploading ? (
                  <Loader2 className="h-5 w-5 animate-spin text-amber-700" />
                ) : (
                  <UploadCloud className="h-5 w-5" />
                )}
              </div>
              <div>
                <p className="text-xs font-semibold text-[#141413]">
                  {uploading
                    ? "Extracting & Running Deterministic Checks..."
                    : "Ingest Vendor Invoice (PDF, PNG, JPG, WEBP)"}
                </p>
                <p className="mt-0.5 text-[11px] text-stone-500">
                  Drag & drop or click to upload · Max 15 MB
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-lg bg-[#141413] px-3 py-1.5 text-xs font-medium text-white shadow-2xs">
              {uploading ? "Processing" : "Select File"}
            </span>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              disabled={uploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFileUpload(f);
                e.target.value = "";
              }}
              className="hidden"
            />
          </label>

          {/* Telemetry Cards */}
          <div className="grid grid-cols-3 gap-3.5 lg:col-span-7">
            <div className="rounded-xl border border-stone-200/90 bg-white px-4.5 py-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-xs text-stone-500">
                <span>Flagged / Duplicate</span>
                <FileWarning className="h-4 w-4 text-amber-700" />
              </div>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-900">
                {metrics.attention}
              </p>
            </div>

            <div className="rounded-xl border border-stone-200/90 bg-white px-4.5 py-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-xs text-stone-500">
                <span>Ready for Review</span>
                <FileCheck className="h-4 w-4 text-sky-700" />
              </div>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-sky-900">
                {metrics.ready}
              </p>
            </div>

            <div className="rounded-xl border border-stone-200/90 bg-white px-4.5 py-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-xs text-stone-500">
                <span>Audited & Approved</span>
                <ShieldCheck className="h-4 w-4 text-emerald-700" />
              </div>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-900">
                {metrics.approved}
              </p>
            </div>
          </div>
        </div>

        {/* Main Grid: Queue Sidebar + Editorial Audit Desk */}
        <div className="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Queue Sidebar (3 cols) */}
          <aside className="flex flex-col rounded-xl border border-stone-200/90 bg-white shadow-xs lg:col-span-3">
            <div className="border-b border-stone-200 p-3.5">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-base font-medium text-[#141413]">
                  Audit Queue
                </h2>
                <span className="font-mono text-[11px] text-stone-500">
                  {filteredInvoices.length} / {invoices.length}
                </span>
              </div>

              {/* Search box */}
              <div className="relative mt-2.5">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-stone-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search vendor or invoice #..."
                  className="w-full rounded-lg border border-stone-200 bg-[#FAF8F5] py-1.5 pr-2.5 pl-8 text-xs text-stone-900 placeholder:text-stone-400 focus:border-stone-800 focus:bg-white focus:outline-none"
                />
              </div>

              {/* Status filter pills */}
              <div className="mt-2.5 flex flex-wrap gap-1">
                {STATUS_FILTERS.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium transition ${
                      statusFilter === st
                        ? "bg-[#141413] text-white"
                        : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[780px] flex-1 divide-y divide-stone-100 overflow-y-auto">
              {loadingList ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-stone-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading audit queue...
                </div>
              ) : filteredInvoices.length === 0 ? (
                <div className="p-6 text-center text-xs leading-relaxed text-stone-500">
                  No invoices match the active filter. Upload a PDF or image
                  above to begin auditing.
                </div>
              ) : (
                filteredInvoices.map((inv) => {
                  const active = inv.id === selectedId;
                  return (
                    <button
                      key={inv.id}
                      type="button"
                      onClick={() => handleSelectInvoice(inv.id)}
                      className={`w-full px-4 py-3 text-left transition ${
                        active
                          ? "border-l-2 border-l-[#141413] bg-[#FAF8F5]"
                          : "hover:bg-stone-50"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-[#141413]">
                          {inv.vendor_name || inv.file_name}
                        </p>
                        <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-stone-900">
                          {inv.total_amount !== null
                            ? `${inv.currency} ${Number(
                                inv.total_amount
                              ).toLocaleString("en-US", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}`
                            : "—"}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[10px] text-stone-500">
                          {inv.invoice_number || "No Inv #"}
                        </span>
                        <InvoiceStatusBadge status={inv.status} compact />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Main Split-Pane Audit Workspace (9 cols) */}
          <div className="lg:col-span-9">
            {loadingDetail ? (
              <div className="flex h-96 items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white text-xs text-stone-500 shadow-xs">
                <Loader2 className="h-4 w-4 animate-spin text-amber-700" />
                Loading invoice ledger & deterministic verification logs...
              </div>
            ) : selectedDetail ? (
              <AuditWorkspace
                invoice={selectedDetail}
                onUpdated={handleInvoiceUpdated}
                onDelete={handleDeleteInvoice}
                onOpenPolicyCheck={(q) => {
                  setRagQuestion(q);
                  setRagOpen(true);
                }}
              />
            ) : (
              <div className="flex h-96 flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 bg-white p-8 text-center shadow-2xs">
                <ShieldCheck className="h-10 w-10 text-stone-300" />
                <h3 className="mt-3 font-serif text-lg font-medium text-stone-800">
                  Editorial Audit Desk Ready
                </h3>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-stone-500">
                  Upload a vendor invoice above to extract structured attributes,
                  verify verbatim source-quote grounding, run deterministic math
                  checks, and record audited sign-offs.
                </p>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Slide-over Policy & Contract RAG Drawer */}
      <KnowledgeBaseDrawer
        open={ragOpen}
        onClose={() => setRagOpen(false)}
        activeInvoiceId={selectedDetail?.id}
        activeVendorName={selectedDetail?.vendor_name}
        initialQuestion={ragQuestion}
      />
    </div>
  );
}