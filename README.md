# InvoiceGuard

AI-powered invoice extraction, deterministic accounting verification, grounded policy RAG, and human-in-the-loop audit workflow built with FastAPI, Groq, Supabase, and Next.js.

## Key Capabilities

* **Source-Grounded Extraction:** Maps standard and equivalent total labels (`Total`, `Grand Total`, `Amount Due`, `Total Due`, `Invoice Total`, `Balance Due`, `Net Amount Payable`) to `total_amount` with source-quote verification, without guessing on conflicting totals or fabricating missing totals from math.
* **Deterministic Audit & Safeguards:** Independently checks line-item arithmetic, subtotal vs. line-item sums, grand-total reconciliation, date order, and exact/similar duplicates while requiring human review and explicit justification for overrides or rejections.
* **Upload Validation:** Enforces a **10 MB** maximum file size on backend and frontend (`MAX_UPLOAD_SIZE_MB = 10`) with magic-byte signature and document integrity checks for PDF, PNG, JPG/JPEG, and WEBP files.