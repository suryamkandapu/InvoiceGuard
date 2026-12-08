import type {
  DuplicateInvoiceInfo,
  FailingCheckItem,
  HumanReviewPayload,
  InvoiceDetail,
  InvoiceSummary,
  PaginatedInvoicesResponse,
  PaymentStatus,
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
  code?: string;
  title?: string;
  existingInvoice?: DuplicateInvoiceInfo;
  failingChecks?: FailingCheckItem[];

  constructor(
    status: number,
    detail: string,
    extras?: {
      code?: string;
      title?: string;
      existingInvoice?: DuplicateInvoiceInfo;
      failingChecks?: FailingCheckItem[];
    }
  ) {
    super(detail);
    this.status = status;
    this.detail = detail;
    this.code = extras?.code;
    this.title = extras?.title;
    this.existingInvoice = extras?.existingInvoice;
    this.failingChecks = extras?.failingChecks;
  }
}

export function getFriendlyErrorSummary(err: unknown): {
  title: string;
  message: string;
  severity: "warning" | "error";
} {
  if (err instanceof ApiError) {
    if (err.status === 409) {
      return {
        title: err.title || "Action Blocked",
        message: err.detail,
        severity: "warning",
      };
    }
    if (err.status === 422) {
      return {
        title: "Validation Issue",
        message: err.detail,
        severity: "warning",
      };
    }
    if (err.status === 400) {
      return {
        title: "Invalid Request",
        message: err.detail,
        severity: "warning",
      };
    }
    if (err.status === 404) {
      return {
        title: "Record Not Found",
        message: "The requested invoice record could not be found. It may have been removed.",
        severity: "warning",
      };
    }
    if (err.status === 502) {
      return {
        title: "Extraction Service Unavailable",
        message:
          "The document extraction service was temporarily unable to process this file. Please try again in a moment.",
        severity: "error",
      };
    }
    if (err.status >= 500) {
      return {
        title: "Unable to Complete Request",
        message:
          "Something went wrong while processing your request. Please try again.",
        severity: "error",
      };
    }
    return {
      title: err.title || "Request Could Not Be Completed",
      message: err.detail,
      severity: "warning",
    };
  }

  return {
    title: "Connection Issue",
    message:
      "Something went wrong while communicating with InvoiceGuard. Please verify the service is running and try again.",
    severity: "error",
  };
}

function sanitizeServerMessage(status: number, raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) {
    if (status === 400) return "The submitted request or file format was invalid.";
    if (status === 422) return "One or more fields could not be validated.";
    return "Something went wrong while processing your request. Please try again.";
  }
  if (status >= 500) {
    return "Something went wrong while processing your request. Please try again.";
  }
  return cleaned;
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = sanitizeServerMessage(res.status, "");
    let code: string | undefined;
    let title: string | undefined;
    let existingInvoice: DuplicateInvoiceInfo | undefined;
    let failingChecks: FailingCheckItem[] | undefined;

    try {
      const body = await res.json();
      const rawDetail = body?.detail;

      if (rawDetail && typeof rawDetail === "object" && !Array.isArray(rawDetail)) {
        code = typeof rawDetail.code === "string" ? rawDetail.code : undefined;
        title = typeof rawDetail.title === "string" ? rawDetail.title : undefined;
        detail = sanitizeServerMessage(
          res.status,
          typeof rawDetail.message === "string" ? rawDetail.message : detail
        );
        if (rawDetail.existing_invoice && typeof rawDetail.existing_invoice === "object") {
          existingInvoice = rawDetail.existing_invoice as DuplicateInvoiceInfo;
        }
        if (Array.isArray(rawDetail.failing_checks)) {
          failingChecks = rawDetail.failing_checks as FailingCheckItem[];
        }
      } else if (typeof rawDetail === "string") {
        detail = sanitizeServerMessage(res.status, rawDetail);
      } else if (Array.isArray(rawDetail)) {
        const humanFields = rawDetail
          .map((d: { loc?: unknown[]; msg?: string }) => {
            const field = Array.isArray(d.loc)
              ? String(d.loc[d.loc.length - 1] || "")
                  .replace(/_/g, " ")
                  .trim()
              : "";
            const msg = (d.msg || "Invalid value").replace(/^Value error,\s*/i, "");
            return field && field !== "body" ? `${field}: ${msg}` : msg;
          })
          .join("; ");
        detail = sanitizeServerMessage(res.status, humanFields);
      }
    } catch {
      const text = await res.text().catch(() => "");
      detail = sanitizeServerMessage(res.status, text);
    }

    throw new ApiError(res.status, detail, {
      code,
      title,
      existingInvoice,
      failingChecks,
    });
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

export interface FetchInvoicesParams {
  status?: string;
  payment_status?: "unpaid" | "paid" | "all";
  search?: string;
  page?: number;
  limit?: number;
}

export async function fetchInvoicesPaginated(
  params: FetchInvoicesParams = {}
): Promise<PaginatedInvoicesResponse> {
  const url = new URL(`${API_BASE}/api/invoices`);
  if (params.status && params.status !== "All" && params.status !== "ALL") {
    url.searchParams.set("status", params.status);
  }
  if (params.payment_status && params.payment_status !== "all") {
    url.searchParams.set("payment_status", params.payment_status);
  }
  if (params.search && params.search.trim()) {
    url.searchParams.set("search", params.search.trim());
  }
  url.searchParams.set("page", String(params.page ?? 1));
  url.searchParams.set("limit", String(params.limit ?? 10));

  const res = await fetch(url.toString(), { cache: "no-store" });
  return handleResponse<PaginatedInvoicesResponse>(res);
}

export async function fetchInvoices(status?: string): Promise<InvoiceSummary[]> {
  const res = await fetchInvoicesPaginated({
    status,
    page: 1,
    limit: 100,
  });
  return res.items;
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

export async function updateInvoicePaymentStatus(
  id: string,
  paymentStatus: PaymentStatus
): Promise<InvoiceDetail> {
  const res = await fetch(`${API_BASE}/api/invoices/${id}/payment-status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payment_status: paymentStatus }),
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
export function getReferenceDocumentFileUrl(documentId: string): string {
  return `${API_BASE}/api/rag/documents/${encodeURIComponent(documentId)}/file`;
}
