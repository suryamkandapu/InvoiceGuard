"use client";

import React, { useEffect, useState } from "react";
import {
  BookOpen,
  FileCheck2,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  ApiError,
  deleteReferenceDocument,
  fetchReferenceDocuments,
  queryKnowledgeBase,
  uploadReferenceDocument,
} from "@/lib/api";
import type {
  RagQueryResponse,
  ReferenceDocType,
  ReferenceDocument,
} from "@/types/invoice";

interface KnowledgeBaseDrawerProps {
  open: boolean;
  onClose: () => void;
  activeInvoiceId?: string;
  activeVendorName?: string | null;
  initialQuestion?: string;
}

const DOC_TYPES: { value: ReferenceDocType; label: string }[] = [
  { value: "vendor_policy", label: "Vendor Policy" },
  { value: "contract", label: "Contract / MSA" },
  { value: "purchase_order", label: "Purchase Order" },
  { value: "rate_card", label: "Rate Card" },
  { value: "tax_rule", label: "Tax Rule" },
];

const QUICK_PROMPTS = [
  "Are these unit prices and quantities within approved contract rate cards?",
  "What payment terms, late fees, and variance tolerances apply to this vendor?",
  "Are tax IDs and tax rates compliant with our tax rules?",
];

export function KnowledgeBaseDrawer({
  open,
  onClose,
  activeInvoiceId,
  activeVendorName,
  initialQuestion,
}: KnowledgeBaseDrawerProps) {
  const [docs, setDocs] = useState<ReferenceDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);

  // Upload state
  const [docType, setDocType] = useState<ReferenceDocType>("vendor_policy");
  const [vendorTag, setVendorTag] = useState("");
  const [uploading, setUploading] = useState(false);

  // RAG Q&A state
  const [question, setQuestion] = useState("");
  const [scopeToInvoice, setScopeToInvoice] = useState(true);
  const [querying, setQuerying] = useState(false);
  const [ragResult, setRagResult] = useState<RagQueryResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      loadDocs();
      if (initialQuestion) {
        setQuestion(initialQuestion);
      }
      if (activeVendorName) {
        setVendorTag(activeVendorName);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialQuestion, activeVendorName]);

  async function loadDocs() {
    setLoadingDocs(true);
    try {
      const list = await fetchReferenceDocuments();
      setDocs(list);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.detail : "Failed to load reference docs."
      );
    } finally {
      setLoadingDocs(false);
    }
  }

  async function handleDocUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      await uploadReferenceDocument(file, docType, vendorTag);
      await loadDocs();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.detail : "Failed to index document."
      );
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleDeleteDoc(id: string) {
    try {
      await deleteReferenceDocument(id);
      setDocs((prev) => prev.filter((d) => d.id !== id));
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.detail : "Failed to delete document."
      );
    }
  }

  async function runQuery(text: string) {
    const clean = text.trim();
    if (clean.length < 3) return;
    setQuerying(true);
    setErrorMsg(null);
    try {
      const res = await queryKnowledgeBase(
        clean,
        scopeToInvoice ? activeInvoiceId : undefined
      );
      setRagResult(res);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.detail : "RAG query failed."
      );
    } finally {
      setQuerying(false);
    }
  }

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    await runQuery(question);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-stone-950/40 backdrop-blur-[2px] transition-opacity">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-stone-200 bg-[#FAF8F5] shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-stone-200 bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-medium text-[#141413]">
                Policy & Contract Knowledge Base
              </h2>
              <p className="text-[11px] text-stone-500">
                pgvector semantic search · FastEmbed BAAI/bge-small · Cited answers
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900"
            aria-label="Close drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {errorMsg && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-900">
              {errorMsg}
            </div>
          )}

          {/* Section 1: Grounded Compliance Q&A */}
          <section className="rounded-xl border border-stone-200/90 bg-white p-4.5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base font-medium text-[#141413]">
                Grounded Compliance Audit
              </h3>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-amber-800">
                <Sparkles className="h-3 w-3" /> Source-cited RAG
              </span>
            </div>

            {/* One-click audit prompts */}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  onClick={() => {
                    setQuestion(qp);
                    runQuery(qp);
                  }}
                  className="rounded-full border border-stone-200 bg-[#FAF8F5] px-2.5 py-1 text-left text-[10px] text-stone-700 transition hover:border-stone-400 hover:bg-stone-100"
                >
                  {qp}
                </button>
              ))}
            </div>

            <form onSubmit={handleAsk} className="mt-3 space-y-2.5">
              <textarea
                rows={3}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a compliance, rate-card, PO, or tax-rule question..."
                className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] p-2.5 text-xs text-stone-900 focus:border-stone-900 focus:bg-white focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                {activeInvoiceId ? (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-stone-600">
                    <input
                      type="checkbox"
                      checked={scopeToInvoice}
                      onChange={(e) => setScopeToInvoice(e.target.checked)}
                      className="rounded border-stone-300 accent-stone-900"
                    />
                    Ground against active invoice
                  </label>
                ) : (
                  <span />
                )}

                <button
                  type="submit"
                  disabled={querying || question.trim().length < 3}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-stone-800 disabled:opacity-50"
                >
                  {querying ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Verify Against Policies
                </button>
              </div>
            </form>

            {ragResult && (
              <div className="mt-4 space-y-3 border-t border-stone-100 pt-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                    Audit Assessment
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                      ragResult.grounded
                        ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                        : "border-amber-300 bg-amber-50 text-amber-900"
                    }`}
                  >
                    {ragResult.grounded
                      ? "Cited in Knowledge Base"
                      : "Insufficient Policy Evidence"}
                  </span>
                </div>

                <div className="rounded-lg border border-stone-200/80 bg-[#FAF8F5] p-3 text-xs leading-relaxed text-stone-800 whitespace-pre-wrap">
                  {ragResult.answer}
                </div>

                {ragResult.citations.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                      Retrieved Evidence ({ragResult.citations.length})
                    </p>
                    {ragResult.citations.map((cit, idx) => (
                      <div
                        key={`${cit.document_id}-${idx}`}
                        className="rounded-lg border border-stone-200 bg-white p-3 text-[11px] shadow-2xs"
                      >
                        <div className="flex items-center justify-between font-mono text-[10px] text-stone-600">
                          <span className="font-semibold text-stone-900">
                            {cit.file_name}
                            {cit.page_number ? ` · p.${cit.page_number}` : ""}
                          </span>
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 text-stone-700">
                            {(cit.similarity * 100).toFixed(0)}% match
                          </span>
                        </div>
                        <p className="mt-1.5 border-l-2 border-amber-400 pl-2.5 italic text-stone-700">
                          “{cit.excerpt}”
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Section 2: Upload & Indexed Reference Docs */}
          <section className="rounded-xl border border-stone-200/90 bg-white p-4.5 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif text-base font-medium text-[#141413]">
                  Reference Document Corpus
                </h3>
                <p className="mt-0.5 text-[11px] text-stone-500">
                  Index MSAs, purchase orders, rate cards, or tax policies
                  (PDF, TXT, MD).
                </p>
              </div>
              <span className="rounded-full border border-stone-200 bg-[#FAF8F5] px-2.5 py-0.5 font-mono text-[11px] text-stone-600">
                {docs.length} indexed
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <select
                value={docType}
                onChange={(e) =>
                  setDocType(e.target.value as ReferenceDocType)
                }
                className="rounded-lg border border-stone-300 bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-stone-900 focus:border-stone-900 focus:outline-none"
              >
                {DOC_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={vendorTag}
                onChange={(e) => setVendorTag(e.target.value)}
                placeholder="Vendor name tag (optional)"
                className="rounded-lg border border-stone-300 bg-[#FAF8F5] px-2.5 py-1.5 text-xs text-stone-900 focus:border-stone-900 focus:outline-none"
              />
            </div>

            <label className="mt-2.5 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-stone-300 bg-[#FAF8F5] px-3 py-2.5 text-xs font-medium text-stone-700 transition hover:border-stone-500 hover:bg-stone-100">
              {uploading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-700" />
                  Chunking & Embedding into pgvector...
                </>
              ) : (
                <>
                  <Upload className="h-3.5 w-3.5" />
                  Upload & Index Reference Document
                </>
              )}
              <input
                type="file"
                accept=".pdf,.txt,.md"
                disabled={uploading}
                onChange={handleDocUpload}
                className="hidden"
              />
            </label>

            <div className="mt-4 divide-y divide-stone-100">
              {loadingDocs ? (
                <p className="py-4 text-center text-xs text-stone-400">
                  Loading reference corpus...
                </p>
              ) : docs.length === 0 ? (
                <p className="py-4 text-center text-xs text-stone-500">
                  No reference policies indexed yet. Upload a contract or policy
                  above to enable grounded compliance checks.
                </p>
              ) : (
                docs.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate font-medium text-stone-900">
                        <FileCheck2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        <span className="truncate">{doc.file_name}</span>
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-stone-500">
                        {doc.document_type}
                        {doc.vendor_name ? ` · ${doc.vendor_name}` : ""}
                        {doc.chunk_count ? ` · ${doc.chunk_count} chunks` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteDoc(doc.id)}
                      className="rounded p-1 text-stone-400 transition hover:bg-red-50 hover:text-red-600"
                      title="Remove document"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}