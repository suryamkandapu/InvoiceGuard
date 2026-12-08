"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

interface DocumentPreviewPaneProps {
  fileName: string;
  fileUrl: string | null;
  mimeType: string | null;
  rawText: string | null | undefined;
  extractionMethod?: string | null;
}

export function DocumentPreviewPane({
  fileName,
  fileUrl,
  mimeType,
  rawText,
  extractionMethod,
}: DocumentPreviewPaneProps) {
  const [mode, setMode] = useState<"document" | "text">("document");
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [copied, setCopied] = useState(false);

  const isPdf = (mimeType || "").toLowerCase().includes("pdf");

  function zoomIn() {
    setZoomPct((z) => Math.min(160, z + 15));
  }

  function zoomOut() {
    setZoomPct((z) => Math.max(70, z - 15));
  }

  function resetZoom() {
    setZoomPct(100);
  }

  function handleCopyText() {
    navigator.clipboard.writeText(rawText || "");
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-stone-200/90 bg-white shadow-2xs md:h-[calc(100vh-13.5rem)] lg:h-full">
      {/* Toolbar Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-[#FAF8F5] px-3.5 py-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMode("document")}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              mode === "document"
                ? "bg-[#1C1B19] text-white shadow-2xs"
                : "text-stone-600 hover:bg-stone-200/70 hover:text-stone-900"
            }`}
          >
            Original Document
          </button>
          <button
            type="button"
            onClick={() => setMode("text")}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              mode === "text"
                ? "bg-[#1C1B19] text-white shadow-2xs"
                : "text-stone-600 hover:bg-stone-200/70 hover:text-stone-900"
            }`}
          >
            Extracted Text
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {mode === "document" && (
            <>
              <button
                type="button"
                onClick={zoomOut}
                disabled={zoomPct <= 70}
                className="rounded-md border border-stone-200 bg-white p-1.5 text-stone-700 transition hover:bg-stone-100 disabled:opacity-40"
                title="Zoom out"
                aria-label="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[44px] text-center font-mono text-[11px] font-medium tabular-nums text-stone-700">
                {zoomPct}%
              </span>
              <button
                type="button"
                onClick={zoomIn}
                disabled={zoomPct >= 160}
                className="rounded-md border border-stone-200 bg-white p-1.5 text-stone-700 transition hover:bg-stone-100 disabled:opacity-40"
                title="Zoom in"
                aria-label="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              {zoomPct !== 100 && (
                <button
                  type="button"
                  onClick={resetZoom}
                  className="rounded-md border border-stone-200 bg-white p-1.5 text-stone-600 transition hover:bg-stone-100"
                  title="Reset zoom to 100%"
                  aria-label="Reset zoom"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}

          {fileUrl && (
            <a
              href={fileUrl}
              target="_blank"
              rel="noreferrer"
              className="ml-1 inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 transition hover:bg-stone-100 hover:text-stone-950"
              title="Open original file in a new tab"
            >
              Open <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {/* File Sub-bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-stone-100 bg-white px-4 py-2 text-[11px] text-stone-500">
        <span className="truncate font-mono">{fileName}</span>
        {extractionMethod && (
          <span className="shrink-0 rounded bg-stone-100 px-2 py-0.5 font-mono text-[10px] text-stone-600">
            {extractionMethod}
          </span>
        )}
      </div>

      {/* Independent Internal Scroll Viewport */}
      <div className="h-[420px] min-h-0 flex-1 overflow-auto bg-stone-100/75 md:h-auto">
        {mode === "document" ? (
          fileUrl ? (
            isPdf ? (
              <div
                className="h-full w-full origin-top-left transition-transform duration-150"
                style={{
                  transform: `scale(${zoomPct / 100})`,
                  width: `${(10000 / zoomPct).toFixed(2)}%`,
                  height: `${(10000 / zoomPct).toFixed(2)}%`,
                }}
              >
                <iframe
                  src={`${fileUrl}#toolbar=1&navpanes=0`}
                  title={fileName}
                  className="h-full w-full border-0"
                />
              </div>
            ) : (
              <div className="flex min-h-full items-center justify-center p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={fileUrl}
                  alt={fileName}
                  style={{
                    maxWidth: `${zoomPct}%`,
                    maxHeight: `${zoomPct}%`,
                  }}
                  className="rounded-lg border border-stone-200 bg-white object-contain shadow-xs transition-all duration-150"
                />
              </div>
            )
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-stone-500">
              <FileText className="h-8 w-8 text-stone-400" />
              <p className="text-xs">
                File preview unavailable. Switch to{" "}
                <strong>Extracted Text</strong> to inspect the document text.
              </p>
            </div>
          )
        ) : (
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-wider text-stone-500">
                Document Text Layer
              </span>
              <button
                type="button"
                onClick={handleCopyText}
                className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 transition hover:bg-stone-50"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-700" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy Text
                  </>
                )}
              </button>
            </div>
            <pre className="whitespace-pre-wrap rounded-lg border border-stone-200 bg-white p-3.5 font-mono text-xs leading-relaxed text-stone-800">
              {rawText || "No extracted text recorded for this invoice."}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}