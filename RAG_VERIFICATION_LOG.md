# InvoiceGuard – RAG Knowledge Base & Policy Verification Log

> **Disclaimer:** Synthetic reference policy documents (`sample_policies/*.pdf`) and test invoices used during verification are sample internal testing materials created for InvoiceGuard evaluation—not official legal, statutory, or government regulations. No secrets or API keys are recorded in this log.

## Environment Configuration Summary

| Environment | Frontend URL | Backend URL | Supabase Project | Notes |
|---|---|---|---|---|
| **Local** | `http://localhost:3000` | `http://localhost:8000` | `https://pgcarkgfmyqxfgktnogq.supabase.co` | Verified via `backend/venv/bin/python` & `pytest` |
| **Production** | `https://invoiceguard-web-lwzu.onrender.com` | `https://invoiceguard-api-pkn2.onrender.com` | `https://pgcarkgfmyqxfgktnogq.supabase.co` | Shares same Supabase project as local `.env` in current session |

## Executed vs. Pending Verification Scope

- **Executed (Automated / API / Service Verification):**
  - Step 1 repository & schema audit (`database/schema.sql`, `rag.py`, `rag_service.py`, `chunker.py`, `embeddings.py`, `policy/page.tsx`, `KnowledgeBaseDrawer.tsx`, `api.ts`).
  - Step 2 generation of `Municipal_Invoice_Processing_Policy_SAMPLE.pdf` and `Invoice_Review_and_GST_Verification_Guidelines_SAMPLE.pdf` in `sample_policies/`.
  - Step 3 local ingestion, persistence, 384-dim `BAAI/bge-small-en-v1.5` embeddings, and `match_document_chunks` RPC verification in Supabase.
  - Step 4 all 7 grounded policy questions (`Q1`–`Q7`) and Step 5 all 6 negative/unrelated hallucination tests (`NEG1`–`NEG6`).
  - Step 6 invoice `AMS-2026-001` (`144f10f3-01fd-4082-9b5a-c7b0f723ad44`) duplicate safeguard (`409`) and all 5 scoped RAG reviewer questions (`6.1`–`6.5`).
  - Step 7 duplicate reference upload (`409`) and temporary policy ingestion + deletion + stale-chunk removal verification (`Temp_Solar_Policy_SAMPLE.pdf`).
  - Step 8 live Render `/health`, `/api/rag/documents`, and `/api/rag/query` smoke checks.
- **Executed (Browser UI Walkthrough):**
  - Verified `/policy` upload (`tax_rule` & `vendor_policy`), `2 docs` counter, `Sample / Synthetic` badges, grounded Q&A (`> ₹2,00,000` approval & GST verification steps with page citations), and negative refusal (`Not Grounded` on out-of-scope travel reimbursement question).
- **Pending (Optional):**
  - Final browser screenshot capture on `/invoices/[id]` (`Policy & RAG` drawer) and separate-project staging isolation if provisioned later.

## Verification Log

| Test ID | Env | Scenario | Question / Operation | Expected | Actual | Status | Evidence | Problems / Fixes / Retest |
|---|---|---|---|---|---|---|---|---|
| `RAG-01` | Local | Schema & RPC Audit | Inspect `reference_documents`, `document_chunks`, `match_document_chunks` | Tables/RPC accessible; schema mismatches flagged | Live DB has `storage_path`, `mime_type`, `page_count` on `reference_documents` and `chunk_index`, `page_number`, `content` on `document_chunks`; `database/schema.sql` lacks those columns | **PASS (Audit)** | Live column & RPC key inspection in `pgcarkgfmyqxfgktnogq` | Documented schema drift between `database/schema.sql` and live Supabase/code; no destructive DB changes made |
| `RAG-02` | Local | Synthetic Policy PDFs | Generate `Municipal_Invoice_Processing_Policy_SAMPLE.pdf` & `Invoice_Review_and_GST_Verification_Guidelines_SAMPLE.pdf` | 2 valid multi-section synthetic PDFs in `sample_policies/` | Created both PDFs (`2,988` bytes and `3,061` bytes, 2 pages each) | **PASS** | `sample_policies/*.pdf` | Em-dash (`—`) in PDF text rendered as `?` in PyMuPDF excerpt (`SAMPLE INTERNAL POLICY DOCUMENT ?`); usable text extracted cleanly |
| `RAG-03` | Local | KB Ingestion & Embeddings | Ingest both sample PDFs; check chunks & 384-dim embeddings | Persisted `reference_documents` + `document_chunks`, `384` dims, `match_document_chunks` returns matches | Both PDFs ingested (`2` pages, `4` chunks each); `384`-dim embeddings persisted; `match_document_chunks` returned matches up to `0.805` similarity | **PASS** | Doc IDs `2b8b0217-0803-43b5-b871-30196a49c607` & `eccfa5f9-9b0d-44ce-97f1-737365583003` | None |
| `RAG-04` | Local | Grounded Q&A (`Q1`–`Q7`) | `What are the payment terms?`, `> ₹50,000` approval, `> ₹2,00,000` approval, PO mandatory, total mismatch, GST review, duplicates | Grounded answers matching sample policies with citations | All 7 questions returned `grounded: True` with accurate policy rules and cited chunks (`sim` `0.663`–`0.818`) | **PASS** | `answer_rag_question()` outputs for `Q1`–`Q7` | Inline `[Source N]` tags were occasionally omitted by LLM even when `citations` were returned; prompt/post-check can be tightened if needed |
| `RAG-05` | Local | Negative & Unrelated (`NEG1`–`NEG6`) | Travel reimbursement, late tax filing penalty, vendor bank account, Finance Director name, electricity policy, sourdough baking | Refuse/state insufficient info; `grounded: False`; no fabricated citations | All 6 questions returned `grounded: False`, `citations: []`, `"No matching policy or reference document found."` | **PASS** | `answer_rag_question()` outputs for `NEG1`–`NEG6` | None |
| `RAG-06` | Local | Invoice + RAG Review (`AMS-2026-001`) | Scoped RAG questions (`6.1`–`6.5`) with `invoice_id="144f10f3-01fd-4082-9b5a-c7b0f723ad44"` | Identify Finance Manager approval (`> ₹50k` to `₹2L`), PO `PO-2026-100`, human review for discrepancy, no auto-approval | All 5 scoped queries returned `grounded: True` with citations and non-auto-approval guidance | **PASS** | Invoice `144f10f3-01fd-4082-9b5a-c7b0f723ad44` (`409` on re-upload) + `6.1`–`6.5` RAG outputs | None |
| `RAG-07` | Local | Duplicate & Delete Isolation | Re-upload `Municipal_Invoice_Processing_Policy_SAMPLE.pdf`; ingest & delete `Temp_Solar_Policy_SAMPLE.pdf` | `409` on duplicate; retrieval before delete, `0` chunks & `grounded: False` after delete | Duplicate raised `409`; `ZEBRA-9941` retrieved before delete; `0` chunks left after delete and follow-up returned `grounded: False` | **PASS** | Temp doc `3fc3c350-902e-4640-97cd-b0d7075fca50` before/after delete check | None |
| `RAG-08` | Prod | Live Render RAG Check | `GET /health`, `GET /api/rag/documents`, `POST /api/rag/query` on `invoiceguard-api-pkn2.onrender.com` | `200 OK` health, indexed docs visible, grounded policy answer returned | `/health` returned `200 OK`; sample PDFs listed; payment terms query returned `grounded: true` (`sim: 0.663`) | **PASS** | Live `curl` responses from `invoiceguard-api-pkn2.onrender.com` | Browser screenshot capture on `invoiceguard-web-lwzu.onrender.com` still pending |
