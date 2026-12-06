import type {
  HumanReviewPayload,
  InvoiceDetail,
  InvoiceSummary,
  RagQueryResponse,
  ReferenceDocType,
  ReferenceDocument,
} from "@/types/invoice";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ||
  "http://localhost:8000";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `Request failed with status ${res.status}`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") {
        detail = body.detail;
      } else if (Array.isArray(body?.detail)) {
        detail = body.detail
          .map((d: { msg?: string }) => d.msg || JSON.stringify(d))
          .join("; ");
      }
    } catch {
      const text = await res.text().catch(() => "");
      if (text) detail = text;
    }
    throw new ApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

export async function checkBackendHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/health`, { cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchInvoices(status?: string): Promise<InvoiceSummary[]> {
  const url = new URL(`${API_BASE}/api/invoices`);
  if (status && status !== "ALL") {
    url.searchParams.set("status", status);
  }
  const res = await fetch(url.toString(), { cache: "no-store" });
  return handleResponse<InvoiceSummary[]>(res);
}

export async function fetchInvoiceDetail(id: string): Promise<InvoiceDetail> {
  const res = await fetch(`${API_BASE}/api/invoices/${id}`, {
    cache: "no-store",
  });
  return handleResponse<InvoiceDetail>(res);
}

export async function uploadInvoiceFile(file: File): Promise<InvoiceDetail> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_BASE}/api/invoices/upload`, {
    method: "POST",
    body: formData,
  });
  return handleResponse<InvoiceDetail>(res);
}

export async function submitInvoiceReview(
  id: string,
  payload: HumanReviewPayload
): Promise<InvoiceDetail> {
  const res = await fetch(`${API_BASE}/api/invoices/${id}/review`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleResponse<InvoiceDetail>(res);
}

export async function deleteInvoiceById(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/invoices/${id}`, {
    method: "DELETE",
  });
  await handleResponse<{ status: string }>(res);
}

export async function fetchReferenceDocuments(): Promise<ReferenceDocument[]> {
  const res = await fetch(`${API_BASE}/api/rag/documents`, {
    cache: "no-store",
  });
  return handleResponse<ReferenceDocument[]>(res);
}

export async function uploadReferenceDocument(
  file: File,
  documentType: ReferenceDocType,
  vendorName?: string
): Promise<ReferenceDocument> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("document_type", documentType);
  if (vendorName && vendorName.trim()) {
    formData.append("vendor_name", vendorName.trim());
  }
  const res = await fetch(`${API_BASE}/api/rag/documents`, {
    method: "POST",
    body: formData,
  });
  return handleResponse<ReferenceDocument>(res);
}

export async function deleteReferenceDocument(documentId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/rag/documents/${documentId}`, {
    method: "DELETE",
  });
  await handleResponse<{ status: string }>(res);
}

export async function queryKnowledgeBase(
  question: string,
  invoiceId?: string
): Promise<RagQueryResponse> {
  const res = await fetch(`${API_BASE}/api/rag/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      invoice_id: invoiceId || null,
    }),
  });
  return handleResponse<RagQueryResponse>(res);
}