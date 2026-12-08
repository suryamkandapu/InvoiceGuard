export type InvoiceStatus =
  | "Processing"
  | "Ready for Review"
  | "Needs Attention"
  | "Potential Duplicate"
  | "Approved"
  | "Rejected"
  | string;

export type PaymentStatus = "unpaid" | "paid";

export type CheckSeverity = "pass" | "warning" | "critical" | string;

export interface VerificationLog {
  id: string;
  check_name: string;
  status: CheckSeverity;
  severity: CheckSeverity;
  message: string;
  related_invoice_id?: string | null;
  created_at: string;
}

export interface InvoiceLineItem {
  id?: string;
  invoice_id?: string;
  description: string;
  quantity: number | null;
  unit_price: number | null;
  tax_rate: number | null;
  line_total: number | null;
  source_quote?: string | null;
}

export interface FieldSourceMeta {
  source_quote?: string | null;
  verified?: boolean;
  warning?: string | null;
}

export interface InvoiceSummary {
  id: string;
  file_name: string;
  vendor_name: string | null;
  invoice_number: string | null;
  purchase_order_number: string | null;
  invoice_date: string | null;
  due_date: string | null;
  currency: string;
  total_amount: number | null;
  status: InvoiceStatus;
  payment_status?: PaymentStatus | string;
  created_at: string;
  updated_at: string;
}

export interface PaginatedInvoicesResponse {
  items: InvoiceSummary[];
  page: number;
  limit: number;
  total: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

export interface InvoiceDetail {
  id: string;
  file_name: string;
  file_url: string | null;
  mime_type: string | null;
  status: InvoiceStatus;
  payment_status?: PaymentStatus | string;
  vendor_name: string | null;
  vendor_tax_id: string | null;
  invoice_number: string | null;
  purchase_order_number: string | null;
  invoice_date: string | null;
  due_date: string | null;
  currency: string;
  subtotal: number | null;
  tax_amount: number | null;
  discount_amount: number | null;
  total_amount: number | null;
  reviewer_notes: string | null;
  reviewed_at: string | null;
  extracted_json: {
    extracted_fields?: Record<string, unknown>;
    field_sources?: Record<string, FieldSourceMeta>;
    raw_text?: string | null;
    extraction_method?: string | null;
  };
  line_items: InvoiceLineItem[];
  verification_logs: VerificationLog[];
  created_at: string;
  updated_at: string;
}

export interface HumanReviewPayload {
  vendor_name?: string | null;
  vendor_tax_id?: string | null;
  invoice_number?: string | null;
  purchase_order_number?: string | null;
  invoice_date?: string | null;
  due_date?: string | null;
  currency?: string | null;
  subtotal?: number | null;
  tax_amount?: number | null;
  discount_amount?: number | null;
  total_amount?: number | null;
  status?: string | null;
  reviewer_notes?: string | null;
  override_critical?: boolean;
  override_reason?: string | null;
  line_items?: InvoiceLineItem[];
}

export interface DuplicateInvoiceInfo {
  id: string;
  file_name: string | null;
  vendor_name: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  due_date?: string | null;
  currency: string;
  total_amount: number | null;
  status: InvoiceStatus;
  payment_status?: PaymentStatus | string;
  match_type?: "file_hash" | "vendor_invoice_number" | string;
}

export interface FailingCheckItem {
  check_name: string;
  title: string;
  severity: CheckSeverity;
  message: string;
  details?: Record<string, unknown>;
}

export type ReferenceDocType =
  | "contract"
  | "purchase_order"
  | "vendor_policy"
  | "rate_card"
  | "tax_rule";

export interface ReferenceDocument {
  id: string;
  file_name: string;
  document_type: ReferenceDocType | string;
  vendor_name?: string | null;
  chunk_count?: number;
  created_at?: string;
}

export interface RagCitation {
  document_id: string;
  file_name: string;
  document_type: string;
  page_number?: number | null;
  excerpt: string;
  similarity: number;
}

export interface RagQueryResponse {
  answer: string;
  grounded: boolean;
  citations: RagCitation[];
}