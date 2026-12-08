"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  FileSearch,
  Layers,
  Lock,
  Plus,
  Scale,
  ShieldCheck,
} from "lucide-react";

interface FaqEntry {
  q: string;
  a: string;
}

const FAQ_ITEMS: FaqEntry[] = [
  {
    q: "How does InvoiceGuard check an uploaded invoice?",
    a: "Uploaded PDFs and images are processed to extract structured header fields and line items, match verbatim source quotes where available, check for duplicates, and run deterministic verification rules across totals, dates, and required fields.",
  },
  {
    q: "What is the difference between verification checks and field grounding?",
    a: "Verification checks evaluate rule-based conditions such as line-item math, subtotal math, grand total math, date sequence, required fields, and duplicates. Field grounding tracks whether extracted values match verbatim text in the source document.",
  },
  {
    q: "What happens when an invoice has critical issues or potential duplicates?",
    a: "Critical issues lock standard approval so discrepancies are reviewed first. You can edit fields or line items and click Save & Re-Verify, reject the invoice, or submit a formal policy override with a mandatory reason.",
  },
  {
    q: "How does the Policy section work?",
    a: "Under Policy, you can upload reference documents such as vendor policies, contracts, purchase orders, rate cards, or tax rules and ask questions that return answers with cited document excerpts.",
  },
];

export default function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#141413]">
      {/* Sticky Editorial Header */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-[#FAF8F5]/95 backdrop-blur-xs">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link href="/" className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1C1B19] text-amber-300 shadow-2xs">
              <Scale className="h-4 w-4" />
            </div>
            <div className="flex items-center gap-2.5">
              <span className="font-serif text-xl font-semibold tracking-tight text-[#141413]">
                InvoiceGuard
              </span>
              <span className="hidden rounded border border-stone-200 bg-white px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-stone-600 sm:inline-block">
                Editorial Audit Desk
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/add-invoice"
              className="hidden rounded-lg px-3 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-200/60 hover:text-stone-950 sm:inline-flex"
            >
              Add Invoice
            </Link>
            <Link
              href="/policy"
              className="hidden rounded-lg px-3 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-200/60 hover:text-stone-950 sm:inline-flex"
            >
              Policy
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-lg bg-[#1C1B19] px-4 py-2 text-xs font-medium text-white shadow-2xs transition hover:bg-stone-800"
            >
              Open Dashboard
              <ArrowRight className="h-3.5 w-3.5 text-amber-300" />
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-5 pt-14 pb-16 sm:px-8 sm:pt-20 sm:pb-24">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500">
                Pre-Payment Invoice Audit & Verification
              </p>

              <h1 className="font-serif text-4xl leading-[1.12] font-semibold tracking-tight text-[#141413] sm:text-5xl lg:text-[3.5rem]">
                Check vendor invoices before payment goes out.
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-stone-600 sm:text-base">
                Catch arithmetic mismatches, missing details, ungrounded fields,
                and duplicate invoices in one place. Review alongside the
                original document and fix issues before sign-off.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1C1B19] px-5 py-3 text-xs font-medium text-white shadow-xs transition hover:bg-stone-800 sm:text-sm"
                >
                  Open Dashboard
                  <ArrowRight className="h-4 w-4 text-amber-300" />
                </Link>
                <Link
                  href="/add-invoice"
                  className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-5 py-3 text-xs font-medium text-stone-900 shadow-2xs transition hover:bg-stone-50 sm:text-sm"
                >
                  <Plus className="h-4 w-4" />
                  Add Invoice
                </Link>
              </div>
            </div>

            {/* Right Preview Card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-stone-200/90 bg-white p-6 shadow-xs">
                <div className="flex items-center justify-between border-b border-stone-100 pb-3.5">
                  <span className="font-serif text-base font-semibold text-[#141413]">
                    Audit Desk Workflow
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-stone-500">
                    Multi-Page
                  </span>
                </div>

                <div className="mt-4 space-y-3.5 text-xs">
                  <div className="flex items-start gap-3 rounded-xl border border-stone-200/70 bg-[#FAF8F5]/70 p-3.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-800">
                      <FileSearch className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="font-semibold text-[#141413]">
                        Source Grounding & Extraction
                      </p>
                      <p className="mt-0.5 leading-relaxed text-stone-600">
                        Extracts vendor, dates, tax, discounts, totals, and line
                        items with source quote tracking.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl border border-stone-200/70 bg-[#FAF8F5]/70 p-3.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-800">
                      <ShieldCheck className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="font-semibold text-[#141413]">
                        Deterministic Verification Ledger
                      </p>
                      <p className="mt-0.5 leading-relaxed text-stone-600">
                        Surfaces critical failures and warnings first across line
                        items, subtotals, totals, dates, and duplicates.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl border border-stone-200/70 bg-[#FAF8F5]/70 p-3.5">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800">
                      <Lock className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="font-semibold text-[#141413]">
                        Controlled Approval & Policy Q&A
                      </p>
                      <p className="mt-0.5 leading-relaxed text-stone-600">
                        Locks approval on unresolved critical checks unless
                        re-verified or overridden with a required reason.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works — Three Steps */}
        <section className="border-y border-stone-200/80 bg-white py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500">
                How It Works
              </p>
              <h2 className="mt-2 font-serif text-2xl font-semibold tracking-tight text-[#141413] sm:text-3xl">
                Three steps from upload to sign-off
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="rounded-2xl border border-stone-200/90 bg-[#FAF8F5] p-6">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1C1B19] font-mono text-xs font-semibold text-amber-300">
                  1
                </span>
                <h3 className="mt-4 font-serif text-lg font-semibold text-[#141413]">
                  Upload what you have
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-stone-600 sm:text-sm">
                  Drop a PDF or image invoice—or upload multiple files at once—on
                  the Add Invoice page to start extraction and verification.
                </p>
              </div>

              <div className="rounded-2xl border border-stone-200/90 bg-[#FAF8F5] p-6">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1C1B19] font-mono text-xs font-semibold text-amber-300">
                  2
                </span>
                <h3 className="mt-4 font-serif text-lg font-semibold text-[#141413]">
                  See what is wrong, and why
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-stone-600 sm:text-sm">
                  Inspect critical issues, warnings, duplicate flags, and field
                  grounding side by side with the original document preview.
                </p>
              </div>

              <div className="rounded-2xl border border-stone-200/90 bg-[#FAF8F5] p-6">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1C1B19] font-mono text-xs font-semibold text-amber-300">
                  3
                </span>
                <h3 className="mt-4 font-serif text-lg font-semibold text-[#141413]">
                  Fix, override, or sign off
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-stone-600 sm:text-sm">
                  Correct fields or line items and click Save & Re-Verify, reject
                  invalid bills, or approve with a recorded audit decision.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Grid ("What's Included") */}
        <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500">
                Workspace Capabilities
              </p>
              <h2 className="mt-2 font-serif text-2xl font-semibold tracking-tight text-[#141413] sm:text-3xl">
                Every tool in one audit desk
              </h2>
            </div>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-800 transition hover:underline"
            >
              Go to Dashboard <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
            {/* Column 1 */}
            <div className="rounded-2xl border border-stone-200/90 bg-white p-6 shadow-2xs">
              <div className="flex items-center gap-2.5">
                <Layers className="h-4 w-4 text-amber-800" />
                <h3 className="font-serif text-base font-semibold text-[#141413]">
                  Ingest & Queue
                </h3>
              </div>
              <p className="mt-1.5 text-xs text-stone-500">
                Bring invoices in and track status across your ledger.
              </p>
              <ul className="mt-4 space-y-3 border-t border-stone-100 pt-4 text-xs">
                <li>
                  <Link href="/add-invoice" className="font-semibold text-[#141413] hover:underline">
                    Multi-file invoice upload
                  </Link>
                  <p className="mt-0.5 text-stone-600">
                    Process PDFs and images independently with per-file results.
                  </p>
                </li>
                <li>
                  <Link href="/dashboard" className="font-semibold text-[#141413] hover:underline">
                    Status overview & filters
                  </Link>
                  <p className="mt-0.5 text-stone-600">
                    Search vendors or invoice numbers and filter by audit status.
                  </p>
                </li>
                <li>
                  <p className="font-semibold text-[#141413]">
                    Duplicate detection
                  </p>
                  <p className="mt-0.5 text-stone-600">
                    Catches duplicate uploads and flags potential duplicates.
                  </p>
                </li>
              </ul>
            </div>

            {/* Column 2 */}
            <div className="rounded-2xl border border-stone-200/90 bg-white p-6 shadow-2xs">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-4 w-4 text-emerald-700" />
                <h3 className="font-serif text-base font-semibold text-[#141413]">
                  Verification & Grounding
                </h3>
              </div>
              <p className="mt-1.5 text-xs text-stone-500">
                Separate deterministic rules from source quote evidence.
              </p>
              <ul className="mt-4 space-y-3 border-t border-stone-100 pt-4 text-xs">
                <li>
                  <p className="font-semibold text-[#141413]">
                    Deterministic verification ledger
                  </p>
                  <p className="mt-0.5 text-stone-600">
                    Checks required fields, line math, subtotals, totals, and dates.
                  </p>
                </li>
                <li>
                  <p className="font-semibold text-[#141413]">
                    Source grounding audit
                  </p>
                  <p className="mt-0.5 text-stone-600">
                    Shows verbatim source quotes and grounded vs. unverified fields.
                  </p>
                </li>
                <li>
                  <p className="font-semibold text-[#141413]">
                    Editable line items & totals
                  </p>
                  <p className="mt-0.5 text-stone-600">
                    Adjust values, match totals, and run Save & Re-Verify.
                  </p>
                </li>
              </ul>
            </div>

            {/* Column 3 */}
            <div className="rounded-2xl border border-stone-200/90 bg-white p-6 shadow-2xs">
              <div className="flex items-center gap-2.5">
                <BookOpen className="h-4 w-4 text-stone-800" />
                <h3 className="font-serif text-base font-semibold text-[#141413]">
                  Policy & Sign-Off
                </h3>
              </div>
              <p className="mt-1.5 text-xs text-stone-500">
                Check policy rules and complete controlled reviews.
              </p>
              <ul className="mt-4 space-y-3 border-t border-stone-100 pt-4 text-xs">
                <li>
                  <Link href="/policy" className="font-semibold text-[#141413] hover:underline">
                    Policy & contract Q&A
                  </Link>
                  <p className="mt-0.5 text-stone-600">
                    Upload reference documents and ask cited policy questions.
                  </p>
                </li>
                <li>
                  <p className="font-semibold text-[#141413]">
                    Approval lock & override
                  </p>
                  <p className="mt-0.5 text-stone-600">
                    Requires a mandatory reason to override critical failures.
                  </p>
                </li>
                <li>
                  <p className="font-semibold text-[#141413]">
                    Approve, reject, or reopen
                  </p>
                  <p className="mt-0.5 text-stone-600">
                    Record reviewer audit notes and inspect audit history.
                  </p>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section className="border-t border-stone-200/80 bg-white py-16 sm:py-20">
          <div className="mx-auto max-w-4xl px-5 sm:px-8">
            <h2 className="font-serif text-2xl font-semibold tracking-tight text-[#141413] sm:text-3xl">
              Frequently asked questions
            </h2>

            <div className="mt-8 divide-y divide-stone-200/80 rounded-2xl border border-stone-200/90 bg-[#FAF8F5]">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="px-5 py-4">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 text-left text-xs font-semibold text-[#141413] sm:text-sm"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-stone-500 transition-transform ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-2.5 pr-6 text-xs leading-relaxed text-stone-600 sm:text-sm">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom CTA Strip */}
        <section className="border-t border-stone-200/80 bg-[#FAF8F5] py-14">
          <div className="mx-auto flex max-w-4xl flex-col items-center px-5 text-center sm:px-8">
            <CheckCircle2 className="h-7 w-7 text-emerald-700" />
            <h2 className="mt-3 font-serif text-2xl font-semibold tracking-tight text-[#141413] sm:text-3xl">
              Start reviewing invoices with full audit visibility
            </h2>
            <p className="mt-2 max-w-lg text-xs leading-relaxed text-stone-600 sm:text-sm">
              Open the dashboard to monitor your queue or upload a new invoice
              to inspect its verification and source grounding results.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-[#1C1B19] px-5 py-2.5 text-xs font-medium text-white shadow-xs transition hover:bg-stone-800 sm:text-sm"
              >
                Open Dashboard
                <ArrowRight className="h-4 w-4 text-amber-300" />
              </Link>
              <Link
                href="/policy"
                className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-5 py-2.5 text-xs font-medium text-stone-900 shadow-2xs transition hover:bg-stone-50 sm:text-sm"
              >
                Explore Policy KB
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-stone-200/80 bg-white py-6 text-center text-xs text-stone-500">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 sm:px-8">
          <span className="font-serif font-medium text-stone-700">
            InvoiceGuard · Editorial Audit Desk
          </span>
          <div className="flex items-center gap-5">
            <Link href="/dashboard" className="hover:text-stone-900">
              Dashboard
            </Link>
            <Link href="/add-invoice" className="hover:text-stone-900">
              Add Invoice
            </Link>
            <Link href="/policy" className="hover:text-stone-900">
              Policy
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}