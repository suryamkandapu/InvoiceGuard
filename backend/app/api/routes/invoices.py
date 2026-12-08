from typing import Any, Dict, Optional
from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from app.schemas.invoice import (
    HumanReviewRequest,
    InvoiceDetailResponse,
    PaginatedInvoicesResponse,
    PaymentStatusUpdateRequest,
)
from app.services.invoice_service import (
    apply_human_review,
    delete_invoice,
    get_invoice_detail,
    list_invoices_paginated,
    process_and_store_invoice,
    update_invoice_payment_status,
)

router = APIRouter(prefix="/invoices", tags=["Invoices"])


@router.post("/upload", response_model=InvoiceDetailResponse)
async def upload_invoice(file: UploadFile = File(...)) -> InvoiceDetailResponse:
    """Upload, extract, and verify an invoice document (PDF, PNG, JPG, WEBP)."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="Uploaded file must have a filename.")
    file_bytes = await file.read()
    return process_and_store_invoice(file_name=file.filename, file_bytes=file_bytes)


@router.get("", response_model=PaginatedInvoicesResponse)
def get_invoices(
    status: Optional[str] = Query(
        default=None,
        description="Optional review status filter",
    ),
    payment_status: Optional[str] = Query(
        default=None,
        description="Optional payment status filter: unpaid or paid",
    ),
    search: Optional[str] = Query(
        default=None,
        description="Optional search by vendor name, invoice number, or file name",
    ),
    page: int = Query(
        default=1,
        ge=1,
        description="1-based page number",
    ),
    limit: int = Query(
        default=10,
        ge=1,
        le=100,
        description="Records per page (default 10)",
    ),
) -> PaginatedInvoicesResponse:
    """List invoices ordered newest first with server-side filters and pagination."""
    return list_invoices_paginated(
        status=status,
        payment_status=payment_status,
        search=search,
        page=page,
        limit=limit,
    )


@router.get("/{invoice_id}", response_model=InvoiceDetailResponse)
def get_invoice(invoice_id: str) -> InvoiceDetailResponse:
    """Retrieve full extracted data, line items, verification logs, and preview URL."""
    return get_invoice_detail(invoice_id)


@router.patch("/{invoice_id}/review", response_model=InvoiceDetailResponse)
def review_invoice(
    invoice_id: str,
    payload: HumanReviewRequest,
) -> InvoiceDetailResponse:
    """Apply human corrections, re-verify math/duplicates, and update review status."""
    return apply_human_review(invoice_id=invoice_id, payload=payload)


@router.patch("/{invoice_id}/payment-status", response_model=InvoiceDetailResponse)
def patch_invoice_payment_status(
    invoice_id: str,
    payload: PaymentStatusUpdateRequest,
) -> InvoiceDetailResponse:
    """Update payment_status ('unpaid' | 'paid'), enforcing Approved status for Paid."""
    return update_invoice_payment_status(
        invoice_id=invoice_id,
        payment_status=payload.payment_status,
    )


@router.delete("/{invoice_id}")
def remove_invoice(invoice_id: str) -> Dict[str, str]:
    """Delete an invoice and remove its underlying file from storage."""
    delete_invoice(invoice_id)
    return {"status": "deleted", "id": invoice_id}