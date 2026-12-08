"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FileCheck2,
  Loader2,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import {
  ConfirmActionModal,
  FriendlyNoticeModal,
} from "@/components/AuditDialogs";
import {
  deleteReferenceDocument,
  fetchReferenceDocuments,
  getFriendlyErrorSummary,
  queryKnowledgeBase,
  getReferenceDocumentFileUrl,
  uploadReferenceDocument,
} from "@/lib/api";
import type {
  RagQueryResponse,
  ReferenceDocType,
  ReferenceDocument,
} from "@/types/invoice";

const DOC_TYPES: { value: ReferenceDocType; label: string }[] = [
  { value: "vendor_policy", label: "Vendor Policy" },
  { value: "contract", label: "Contract / MSA" },
  { value: "purchase_order", label: "Purchase Order" },
  { value: "rate_card", label: "Rate Card" },
  { value: "tax_rule", label: "Tax Rule" },
];

const QUICK_QUESTIONS = [
  "What are the approval thresholds for hardware or vendor purchases?",
  "What payment terms and late fee or variance rules apply?",
  "Are tax rates and vendor tax IDs compliant with policy?",
];

function isSampleOrSyntheticDoc(doc: ReferenceDocument): boolean {
  const name = (doc.file_name || "").toLowerCase();
  return (
    name.includes("sample") ||
    name.includes("synthetic") ||
    name.includes("mock") ||
    name.includes("demo") ||
    name.includes("example")
  );
}

export default function PolicyPage() {
  const [docs, setDocs] = useState<ReferenceDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);

  const [docType, setDocType] = useState<ReferenceDocType>("vendor_policy");
  const [vendorTag, setVendorTag] = useState("");
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [docToDelete, setDocToDelete] = useState<ReferenceDocument | null>(
    null
  );
  const [deletingDoc, setDeletingDoc] = useState(false);

  const [question, setQuestion] = useState("");
  const [querying, setQuerying] = useState(false);
  const [ragResult, setRagResult] = useState<RagQueryResponse | null>(null);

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

  const loadDocs = useCallback(async () => {
    setLoadingDocs(true);
    try {
      const list = await fetchReferenceDocuments();
      setDocs(list);
    } catch (err) {
      const friendly = getFriendlyErrorSummary(err);
      setNoticeModal({
        open: true,
        title: friendly.title,
        message: friendly.message,
        severity: friendly.severity,
      });
    } finally {
      setLoadingDocs(false);
    }
  }, []);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  async function processReferenceFile(file: File) {
    const lowerName = file.name.toLowerCase();
    const allowed = [".pdf", ".txt", ".md"].some((ext) => lowerName.endsWith(ext));
    if (!allowed) {
      setNoticeModal({
        open: true,
        title: "Unsupported Document Format",
        message: `"${file.name}" is not supported. Please drop or select a PDF, TXT, or MD file.`,
        severity: "warning",
      });
      return;
    }
    setUploading(true);
    try {
      await uploadReferenceDocument(file, docType, vendorTag);
      await loadDocs();
      setNoticeModal({
        open: true,
        title: "Reference Document Indexed",
        message: `"${file.name}" has been uploaded and indexed into the policy knowledge base.`,
        severity: "success",
      });
    } catch (err) {
      const friendly = getFriendlyErrorSummary(err);
      setNoticeModal({
        open: true,
        title: friendly.title,
        message: friendly.message,
        severity: friendly.severity,
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await processReferenceFile(file);
    e.target.value = "";
  }

  function handleDragOver(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!uploading) setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }

  async function handleDrop(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (uploading) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await processReferenceFile(file);
  }

  async function handleConfirmDeleteDoc() {
    if (!docToDelete || deletingDoc) return;
    setDeletingDoc(true);
    const target = docToDelete;
    try {
      await deleteReferenceDocument(target.id);
      setDocs((prev) => prev.filter((d) => d.id !== target.id));
      setDocToDelete(null);
      setNoticeModal({
        open: true,
        title: "Reference Document Removed",
        message: `"${target.file_name}" has been deleted from the knowledge base.`,
        severity: "success",
      });
    } catch (err) {
      setDocToDelete(null);
      const friendly = getFriendlyErrorSummary(err);
      setNoticeModal({
        open: true,
        title: friendly.title,
        message: friendly.message,
        severity: friendly.severity,
      });
    } finally {
      setDeletingDoc(false);
    }
  }

  async function runQuestion(text: string) {
    const clean = text.trim();
    if (clean.length < 3 || querying) return;
    setQuerying(true);
    try {
      const res = await queryKnowledgeBase(clean);
      setRagResult(res);
    } catch (err) {
      const friendly = getFriendlyErrorSummary(err);
      setNoticeModal({
        open: true,
        title: friendly.title,
        message: friendly.message,
        severity: friendly.severity,
      });
    } finally {
      setQuerying(false);
    }
  }

  async function handleSubmitQuestion(e: React.FormEvent) {
    e.preventDefault();
    await runQuestion(question);
  }

  return (
    <div className="space-y-5">
      {/* Separation Note from Deterministic Verification */}
      <div className="rounded-xl border border-stone-200/80 bg-white px-4 py-3 text-xs text-stone-600 shadow-2xs">
        <span className="font-semibold text-[#141413]">
          Policy & Contract Guidance:{" "}
        </span>
        Answers are retrieved from indexed reference documents and remain
        separate from deterministic invoice arithmetic, date, and duplicate
        checks.
      </div>

      {/* Split Layout: Left Reference Documents (6 cols) + Right Ask a Question (6 cols) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Section: Reference Documents */}
        <section className="rounded-xl border border-stone-200/90 bg-white p-5 shadow-2xs lg:col-span-6">
          <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-3.5">
            <div>
              <h2 className="font-serif text-lg font-semibold text-[#141413]">
                Reference Documents
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                Upload contracts, rate cards, tax rules, or policies (PDF, TXT,
                MD)
              </p>
            </div>
            <span className="rounded-full border border-stone-200 bg-[#FAF8F5] px-2.5 py-0.5 font-mono text-[11px] font-medium text-stone-700">
              {docs.length} {docs.length === 1 ? "doc" : "docs"}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-stone-600">
                Document Type
              </label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as ReferenceDocType)}
                className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-2 text-xs text-stone-900 focus:border-[#1C1B19] focus:bg-white focus:outline-none"
              >
                {DOC_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-stone-600">
                Vendor Tag (Optional)
              </label>
              <input
                type="text"
                value={vendorTag}
                onChange={(e) => setVendorTag(e.target.value)}
                placeholder="e.g., BluePeak Technology"
                className="w-full rounded-lg border border-stone-300 bg-[#FAF8F5] px-3 py-2 text-xs text-stone-900 focus:border-[#1C1B19] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <label
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`mt-3.5 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-4 py-5 text-center text-xs font-medium transition ${
              isDragging
                ? "border-amber-600 bg-amber-50/70 text-amber-950"
                : "border-stone-300 bg-[#FAF8F5] text-stone-700 hover:border-stone-500 hover:bg-stone-100/70"
            }`}
          >
            {uploading ? (
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-amber-700" />
                Uploading & indexing reference document...
              </span>
            ) : isDragging ? (
              <span className="flex items-center gap-2 text-amber-900">
                <Upload className="h-4 w-4 text-amber-700" />
                Drop file here to upload & index
              </span>
            ) : (
              <>
                <span className="flex items-center gap-2">
                  <Upload className="h-4 w-4 text-stone-600" />
                  Drag & drop a file here, or click to browse
                </span>
                <span className="font-mono text-[10px] font-normal text-stone-500">
                  Supports PDF, TXT, or MD
                </span>
              </>
            )}
            <input
              type="file"
              accept=".pdf,.txt,.md"
              disabled={uploading}
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          {/* Uploaded Documents List */}
          <div className="mt-5">
            <p className="mb-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-stone-500">
              Indexed Documents
            </p>

            {loadingDocs ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-stone-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading reference documents...
              </div>
            ) : docs.length === 0 ? (
              <div className="rounded-xl border border-stone-200/80 bg-[#FAF8F5] p-6 text-center text-xs text-stone-500">
                No reference documents uploaded yet. Add a policy or contract
                above to ask grounded questions.
              </div>
            ) : (
              <div className="divide-y divide-stone-100 rounded-xl border border-stone-200/80 bg-white">
                {docs.map((doc) => {
                  const sampleFlag = isSampleOrSyntheticDoc(doc);
                  return (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-xs transition hover:bg-[#FAF8F5]/80"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <FileCheck2 className="h-4 w-4 shrink-0 text-emerald-700" />
                          <span
                            className="truncate font-medium text-[#141413]"
                            title={doc.file_name}
                          >
                            {doc.file_name}
                          </span>
                          {sampleFlag && (
                            <span className="shrink-0 whitespace-nowrap rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-900">
                              Sample / Synthetic
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate font-mono text-[11px] text-stone-500">
                          {doc.document_type}
                          {doc.vendor_name ? ` · ${doc.vendor_name}` : ""}
                          {typeof doc.chunk_count === "number"
                            ? ` · ${doc.chunk_count} chunks`
                            : ""}
                          {" · Indexed"}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <a
                          href={getReferenceDocumentFileUrl(doc.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex shrink-0 items-center whitespace-nowrap rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-stone-700 transition hover:border-stone-400 hover:bg-stone-50"
                        >
                          View PDF
                        </a>
                        <button
                          type="button"
                          onClick={() => setDocToDelete(doc)}
                          className="shrink-0 rounded-lg p-1.5 text-stone-400 transition hover:bg-red-50 hover:text-red-700"
                          title="Delete reference document"
                          aria-label={`Delete ${doc.file_name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right Section: Ask a Policy Question */}
        <section className="rounded-xl border border-stone-200/90 bg-white p-5 shadow-2xs lg:col-span-6">
          <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-800">
                <BookOpen className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-serif text-lg font-semibold text-[#141413]">
                  Ask a Policy Question
                </h2>
                <p className="text-xs text-stone-500">
                  Query indexed policies and contracts with source citations
                </p>
              </div>
            </div>
          </div>

          {/* Quick Prompts */}
          <div className="mt-4 flex flex-wrap gap-1.5">
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  setQuestion(q);
                  runQuestion(q);
                }}
                className="rounded-full border border-stone-200 bg-[#FAF8F5] px-3 py-1 text-left text-[11px] text-stone-700 transition hover:border-stone-400 hover:bg-stone-100"
              >
                {q}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmitQuestion} className="mt-3.5 space-y-3">
            <textarea
              rows={3}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a question about approval thresholds, payment terms, rate cards, or tax rules..."
              className="w-full rounded-xl border border-stone-300 bg-[#FAF8F5] p-3 text-xs text-stone-900 focus:border-[#1C1B19] focus:bg-white focus:outline-none"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={querying || question.trim().length < 3}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {querying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5 text-amber-300" />
                )}
                {querying ? "Searching..." : "Ask Policy"}
              </button>
            </div>
          </form>

          {/* RAG Answer & Citations */}
          {ragResult && (
            <div className="mt-5 space-y-3.5 border-t border-stone-100 pt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                  Policy Response
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                    ragResult.grounded
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                      : "border-amber-300 bg-amber-50 text-amber-900"
                  }`}
                >
                  {ragResult.grounded ? (
                    <>
                      <CheckCircle2 className="h-3 w-3 text-emerald-700" />
                      Grounded
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3 w-3 text-amber-700" />
                      Not Grounded
                    </>
                  )}
                </span>
              </div>

              <div className="whitespace-pre-wrap rounded-xl border border-stone-200/90 bg-[#FAF8F5] p-4 text-xs leading-relaxed text-stone-800">
                {ragResult.answer ||
                  "No relevant policy or contract passages were found in the indexed documents."}
              </div>

              {ragResult.citations && ragResult.citations.length > 0 ? (
                <div className="space-y-2">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                    Sources ({ragResult.citations.length})
                  </p>
                  {ragResult.citations.map((cit, i) => (
                    <div
                      key={`${cit.document_id}-${i}`}
                      className="rounded-xl border border-stone-200/90 bg-white p-3 text-xs shadow-2xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="font-semibold text-[#141413]">
                          {cit.file_name}
                          {typeof cit.page_number === "number"
                            ? ` · p. ${cit.page_number}`
                            : ""}
                        </span>
                        <span className="rounded bg-stone-100 px-2 py-0.5 text-[10px] text-stone-700">
                          {(cit.similarity * 100).toFixed(0)}% match
                        </span>
                      </div>
                      <p className="mt-1.5 border-l-2 border-amber-400 pl-2.5 italic text-stone-700">
                        &ldquo;{cit.excerpt}&rdquo;
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                !ragResult.grounded && (
                  <p className="text-[11px] text-stone-500">
                    No matching source citations found. Upload additional policy
                    or contract documents on the left to ground this answer.
                  </p>
                )
              )}
            </div>
          )}
        </section>
      </div>

      <ConfirmActionModal
        open={Boolean(docToDelete)}
        title="Delete Reference Document"
        message={
          docToDelete
            ? `Remove "${docToDelete.file_name}" from the policy knowledge base?`
            : ""
        }
        confirmLabel="Delete Document"
        busy={deletingDoc}
        onConfirm={handleConfirmDeleteDoc}
        onClose={() => setDocToDelete(null)}
      />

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