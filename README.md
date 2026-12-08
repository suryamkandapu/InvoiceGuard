# The Invoice That Almost Got Paid: Suryam Kandapu

## The problem, in my words

City council teams manually process hundreds of supplier invoices, increasing the risk of incorrect entries and duplicate payments.

I built **InvoiceGuard**, an AI-assisted invoice processing and verification tool that extracts invoice details, validates financial information, detects duplicates, and helps clerks make safer approval decisions.

**Key features:**
- Upload PDF invoices and scanned images.
- Extract vendor, invoice number, dates, line items, tax, and totals.
- Display the original invoice alongside extracted data.
- Detect missing fields, calculation errors, and duplicates.
- Edit, approve, or reject invoices with an audit trail.
- Use RAG-based policy Q&A with uploaded reference documents.

**Core principle:** AI never automatically approves invoices or initiates payments. Final decisions remain with a human reviewer.

## Questions I asked (and the answers), and questions I'd still ask

The challenge did not provide detailed business rules, so I proceeded with documented assumptions.

Questions I'd ask the council:
- Which invoice fields are mandatory?
- What are the tax, discount, and rounding rules?
- How should duplicate invoices be identified?
- Who can approve or reject invoices?
- Which purchase orders, contracts, and policies should be used for verification?
- What security, retention, and audit requirements apply?

Questions still open include approval thresholds, accounting-system integrations, and exact retention policies.

## Assumptions I made

- Both digital PDFs and scanned invoices must be supported.
- Missing or uncertain values should be flagged, never guessed.
- Financial calculations must be validated using backend logic, not just AI.
- Duplicate invoices should be blocked or flagged for review.
- Critical validation issues block normal approval.
- Overrides require a reason and are recorded in the audit trail.
- Human reviewers always make the final approval decision.

These are implementation assumptions, not confirmed council policies.

## What I built and how to run it

### Tech stack

- **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS, shadcn/ui.
- **Backend:** Python, FastAPI, Pydantic.
- **AI:** Groq API with GPT-OSS models.
- **Document processing:** PyMuPDF, Tesseract OCR, Pillow.
- **RAG:** FastEmbed, BGE-small embeddings, Supabase pgvector.
- **Database and storage:** Supabase PostgreSQL and Storage.

### Processing workflow

1. Upload and validate the invoice file.
2. Extract text using PDF processing or OCR.
3. Use an LLM to extract structured invoice fields with supporting source text.
4. Validate amounts, dates, required fields, and calculations deterministically.
5. Check for exact and potential duplicates.
6. Store the invoice and verification results.
7. Let the clerk review, edit, approve, or reject it.

### Important safeguards

- Decimal-based financial calculations.
- SHA-256 file duplicate detection.
- Vendor and invoice-number matching.
- Source-text grounding for extracted fields.
- Critical issues block normal approval.
- Override reasons and review actions are recorded.

### RAG Knowledge Base

Users can upload policies, contracts, purchase orders, and rate cards. Documents are chunked, embedded, and stored in Supabase pgvector. Questions are answered using retrieved document content with supporting references.

### Run locally

```bash
git clone https://github.com/suryamkandapu/InvoiceGuard
cd InvoiceGuard

# Backend
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload

# Frontend (in another terminal)
cd frontend
npm install
npm run dev
```

Configure the required Supabase and Groq environment variables using the repository's example files. Set up the database schema and storage before running the application.

### Live deployment

- Frontend: https://invoiceguard-web-lwzu.onrender.com
- Backend: https://invoiceguard-api-pkn2.onrender.com

## How I checked it works

| # | Invoice Name | Test Scenario | Validation Performed | Observed Result |
|---|---|---|---|---|
| 1 | Meridian Cloud | Subtotal mismatch | Subtotal and line-item calculations | Critical issue detected; normal approval blocked |
| 2 | Northstar | Clean invoice | Field extraction and financial validation | Extraction and financial checks passed |
| 3 | Bluepeak | Discount and total calculations | Discount validation and duplicate detection | Calculations validated; duplicate-warning flow tested |
| 4 | Terraform Office Supplies | Clean PDF invoice | Invoice details, subtotal, GST, and grand total | Verified: ₹16,500 subtotal + ₹2,970 GST = ₹19,470 total |
| 5 | Vijaya Auto Components | Degraded scanned invoice | OCR extraction and field reliability | Vendor and total partially recovered; uncertain fields required human review |

**Additional checks:**
- Critical issues block normal approval.
- Overrides require a reason.
- Rejected invoices cannot be directly approved.
- Field edits and status changes are recorded in the audit trail.

**Known limitation:** OCR accuracy decreases with blurry, skewed, and low-resolution scans. Uncertain information requires manual verification.

See `VERIFICATION_LOG.md` for additional test details.

## How I used AI tools

- **Claude:** Code inspection, implementation assistance, debugging, and OCR improvements.
- **Gemini:** Architecture discussions and prompt refinement.
- **ChatGPT:** Technical reasoning, validation logic, debugging guidance, and documentation.

AI was used for invoice extraction and policy Q&A. Financial calculations and approval safeguards are handled by backend logic. I reviewed and tested the generated changes.

**Approximate time spent:** [Enter your actual time.]

## What I'd do next with more time

- Improve OCR accuracy for difficult scans.
- Add purchase-order and contract matching.
- Implement configurable approval thresholds and multi-level approvals.
- Strengthen role-based access control.
- Add accounting-system integrations.
- Expand automated tests with more real-world invoices.

## Working Video Demo

(https://drive.google.com/file/d/1lr2_xkQuJed_OdpESVhm2_zG03FxnXKk/view)
