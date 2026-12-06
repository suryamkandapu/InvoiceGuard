from typing import Any, Dict, List, Optional
from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from app.schemas.invoice import HumanReviewRequest, InvoiceDetailResponse
from app.services.invoice_service import (
    apply_human_review,
    delete_invoice,
    get_invoice_detail,
    list_invoices,
    process_and_store_invoice,
)

router = APIRouter(prefix="/invoices", tags=["Invoices"])


@router.post("/upload", response_model=InvoiceDetailResponse)
async def upload_invoice(file: UploadFile = File(...)) -> InvoiceDetailResponse:
    """Upload, extract, and verify an invoice document (PDF, PNG, JPG, WEBP)."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="Uploaded file must have a filename.")
    file_bytes = await file.read()
    return process_and_store_invoice(file_name=file.filename, file_bytes=file_bytes)


@router.get("", response_model=List[Dict[str, Any]])
def get_invoices(
    status: Optional[str] = Query(
        default=None,
        description="Optional filter: verified, needs_review, flagged, approved, rejected",
    ),
) -> List[Dict[str, Any]]:
    """List all processed invoices ordered newest first."""
    return list_invoices(status=status)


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


@router.delete("/{invoice_id}")
def remove_invoice(invoice_id: str) -> Dict[str, str]:
    """Delete an invoice and remove its underlying file from storage."""
    delete_invoice(invoice_id)
    return {"status": "deleted", "id": invoice_id}