-- 1. Enable pgvector extension for RAG embeddings
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Invoices Table
CREATE TABLE IF NOT EXISTS invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    file_hash TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    extraction_method TEXT CHECK (extraction_method IN ('pdf_text', 'ocr', 'hybrid')),
    raw_text TEXT,
    vendor_name TEXT,
    invoice_number TEXT,
    normalized_vendor_name TEXT,
    normalized_invoice_number TEXT,
    invoice_date DATE,
    due_date DATE,
    purchase_order_number TEXT,
    currency TEXT,
    subtotal NUMERIC(14, 2),
    tax_amount NUMERIC(14, 2),
    total_amount NUMERIC(14, 2),
    amount_due NUMERIC(14, 2),
    extracted_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
    field_sources JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'Processing'
        CHECK (status IN ('Processing', 'Ready for Review', 'Needs Attention', 'Potential Duplicate', 'Approved', 'Rejected')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Invoice Line Items Table
CREATE TABLE IF NOT EXISTS invoice_line_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    description TEXT,
    quantity NUMERIC(12, 4),
    unit_price NUMERIC(14, 4),
    tax_rate NUMERIC(6, 4),
    line_total NUMERIC(14, 2)
);

-- 4. Deterministic Verification & Duplicate Results Table
CREATE TABLE IF NOT EXISTS verification_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    check_name TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('pass', 'warning', 'critical')),
    message TEXT NOT NULL,
    related_invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Human Review Audit History Table
CREATE TABLE IF NOT EXISTS review_actions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    action_type TEXT NOT NULL,
    field_name TEXT,
    old_value TEXT,
    new_value TEXT,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. RAG Reference Documents Table
CREATE TABLE IF NOT EXISTS reference_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    document_type TEXT NOT NULL,
    vendor_name TEXT,
    purchase_order_number TEXT,
    file_hash TEXT NOT NULL,
    ingestion_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (ingestion_status IN ('pending', 'processing', 'indexed', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. RAG Document Chunks & Embeddings Table (384 dims for BAAI/bge-small-en-v1.5)
CREATE TABLE IF NOT EXISTS document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES reference_documents(id) ON DELETE CASCADE,
    chunk_text TEXT NOT NULL,
    embedding VECTOR(384) NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Indexes for Fast Lookups & Vector Similarity Search
CREATE INDEX IF NOT EXISTS idx_invoices_norm_vendor ON invoices(normalized_vendor_name);
CREATE INDEX IF NOT EXISTS idx_invoices_norm_inv_num ON invoices(normalized_invoice_number);
CREATE INDEX IF NOT EXISTS idx_invoices_file_hash ON invoices(file_hash);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);
CREATE INDEX IF NOT EXISTS idx_document_chunks_doc_id ON document_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding ON document_chunks USING hnsw (embedding vector_cosine_ops);

-- 9. Parameterized Vector Similarity Search RPC Function
CREATE OR REPLACE FUNCTION match_document_chunks(
    query_embedding VECTOR(384),
    match_threshold FLOAT DEFAULT 0.55,
    match_count INT DEFAULT 5,
    filter_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE (
    id UUID,
    document_id UUID,
    chunk_text TEXT,
    metadata JSONB,
    similarity FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        dc.id,
        dc.document_id,
        dc.chunk_text,
        dc.metadata,
        1 - (dc.embedding <=> query_embedding) AS similarity
    FROM document_chunks dc
    WHERE (filter_metadata = '{}'::jsonb OR dc.metadata @> filter_metadata)
      AND (1 - (dc.embedding <=> query_embedding)) >= match_threshold
    ORDER BY dc.embedding <=> query_embedding
    LIMIT match_count;
END;
$$;

-- 10. Private Storage Buckets
INSERT INTO storage.buckets (id, name, public)
VALUES
    ('invoices', 'invoices', false),
    ('reference-docs', 'reference-docs', false)
ON CONFLICT (id) DO NOTHING;