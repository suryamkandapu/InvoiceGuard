import math
import re
import threading
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional
from fastapi import HTTPException
from app.config import get_settings
from app.database.supabase_client import get_supabase_client
from app.schemas.invoice import (
    HumanReviewRequest,
    InvoiceDetailResponse,
    PaginatedInvoicesResponse,
)
from app.services.document_processor import process_document
from app.services.llm_extractor import extract_invoice_data
from app.services.storage_service import create_signed_invoice_url, upload_invoice_file
from app.services.verification_engine import (
    CHECK_LABELS,
    find_exact_duplicate_invoice,
    run_invoice_verification,
)
from app.utils.file_validator import validate_uploaded_file

_INVOICE_INGEST_LOCK = threading.Lock()

INVOICE_SUMMARY_COLUMNS = (
    "id, file_name, vendor_name, invoice_number, purchase_order_number, "
    "invoice_date, due_date, currency, total_amount, status, payment_status, "
    "created_at, updated_at"
)


def _num_to_float(val: Any) -> Optional[float]:
    if val is None or val == "":
        return None
    if isinstance(val, Decimal):
        return float(val)
    try:
        return float(val)
    except Exception:
        return None


def _date_to_iso(val: Any) -> Optional[str]:
    if val is None or val == "":
        return None
    if isinstance(val, date):
        return val.isoformat()
    return str(val)[:10]


def _normalize_key(val: Optional[str]) -> Optional[str]:
    if not val:
        return None
    cleaned = re.sub(r"[^a-z0-9]", "", val.lower())
    return cleaned or None


def _normalize_payment_status(val: Optional[str]) -> Optional[str]:
    if val is None:
        return None
    cleaned = val.strip().lower()
    if not cleaned or cleaned == "all":
        return None
    if cleaned not in ("unpaid", "paid"):
        raise HTTPException(
            status_code=422,
            detail="Invalid payment_status. Allowed values are 'unpaid' and 'paid'.",
        )
    return cleaned


def _build_existing_invoice_payload(existing: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(existing["id"]),
        "file_name": existing.get("file_name"),
        "vendor_name": existing.get("vendor_name"),
        "invoice_number": existing.get("invoice_number"),
        "invoice_date": _date_to_iso(existing.get("invoice_date")),
        "due_date": _date_to_iso(existing.get("due_date")),
        "currency": existing.get("currency") or "USD",
        "total_amount": _num_to_float(existing.get("total_amount")),
        "status": existing.get("status") or "Ready for Review",
        "payment_status": (existing.get("payment_status") or "unpaid").lower(),
        "match_type": existing.get("match_type") or "file_hash",
    }


def _raise_duplicate_invoice_conflict(existing: Dict[str, Any]) -> None:
    info = _build_existing_invoice_payload(existing)
    vendor = info["vendor_name"] or "this vendor"
    inv_num = info["invoice_number"]
    if info["match_type"] == "file_hash" and not inv_num:
        summary = (
            f"This exact invoice file ({info['file_name']}) is already in your Audit Queue."
        )
    elif inv_num:
        summary = (
            f"An invoice from {vendor} with invoice number {inv_num} "
            "is already in your Audit Queue."
        )
    else:
        summary = f"An identical invoice from {vendor} is already in your Audit Queue."

    raise HTTPException(
        status_code=409,
        detail={
            "code": "DUPLICATE_INVOICE",
            "title": "Invoice Already Exists",
            "message": summary,
            "existing_invoice": info,
        },
    )


def _map_status_to_db(status: Optional[str], checks: Optional[List[Any]] = None) -> str:
    if not status:
        return "Ready for Review"
    s = status.strip()
    valid_db = {
        "Processing",
        "Ready for Review",
        "Needs Attention",
        "Potential Duplicate",
        "Approved",
        "Rejected",
    }
    if s in valid_db:
        return s

    lower = s.lower()
    if lower in ("approved", "approve"):
        return "Approved"
    if lower in ("rejected", "reject"):
        return "Rejected"
    if lower in ("potential duplicate", "duplicate"):
        return "Potential Duplicate"
    if lower in ("flagged", "fail"):
        if checks and any(
            "duplicate" in getattr(c, "check_name", "").lower()
            and getattr(c, "status", "") == "fail"
            for c in checks
        ):
            return "Potential Duplicate"
        return "Needs Attention"
    if lower in ("needs_attention", "needs attention", "warning"):
        return "Needs Attention"
    if lower in (
        "verified",
        "ready_for_review",
        "ready for review",
        "needs_review",
        "needs review",
        "pass",
    ):
        return "Ready for Review"
    return "Ready for Review"


def _map_severity_to_db(status: str) -> str:
    lower = (status or "").lower()
    if lower in ("fail", "critical"):
        return "critical"
    if lower == "warning":
        return "warning"
    return "pass"


def _serialize_header_for_db(data: Dict[str, Any]) -> Dict[str, Any]:
    vendor = data.get("vendor_name")
    inv_num = data.get("invoice_number")
    return {
        "vendor_name": vendor,
        "invoice_number": inv_num,
        "normalized_vendor_name": _normalize_key(vendor),
        "normalized_invoice_number": _normalize_key(inv_num),
        "invoice_date": _date_to_iso(data.get("invoice_date")),
        "due_date": _date_to_iso(data.get("due_date")),
        "purchase_order_number": data.get("purchase_order_number"),
        "currency": data.get("currency") or "USD",
        "subtotal": _num_to_float(data.get("subtotal")),
        "tax_amount": _num_to_float(data.get("tax_amount")),
        "total_amount": _num_to_float(data.get("total_amount")),
        "amount_due": _num_to_float(data.get("amount_due")),
    }


def _persist_verification_results(sb: Any, invoice_id: str, checks: List[Any]) -> None:
    sb.table("verification_results").delete().eq("invoice_id", invoice_id).execute()
    if not checks:
        return
    rows = []
    for c in checks:
        details = getattr(c, "details", None) or {}
        related_id = details.get("duplicate_invoice_id") or details.get("related_invoice_id")
        rows.append(
            {
                "invoice_id": invoice_id,
                "check_name": c.check_name,
                "severity": _map_severity_to_db(c.status),
                "message": c.message,
                "related_invoice_id": related_id,
            }
        )
    sb.table("verification_results").insert(rows).execute()


def _cleanup_storage_best_effort(sb: Any, storage_path: Optional[str]) -> None:
    if not storage_path:
        return
    try:
        settings = get_settings()
        sb.storage.from_(settings.SUPABASE_INVOICES_BUCKET).remove([storage_path])
    except Exception:
        pass



_INVOICE_KEYWORDS = (
    "invoice",
    "tax invoice",
    "bill to",
    "gstin",
    "gst",
    "subtotal",
    "total",
    "amount due",
    "due date",
    "purchase order",
    "po number",
    "qty",
    "quantity",
    "unit price",
)


def _evaluate_invoice_document_gate(
    raw_text: str,
    extracted: "LLMInvoiceExtraction",
) -> tuple[bool, str, str, str]:
    """
    Validate that the uploaded document resembles an invoice and has at least 5
    matched/grounded invoice details before persisting.
    Returns (is_valid, code, title, message).
    """
    text_lower = (raw_text or "").lower()
    keyword_matches = sum(1 for kw in _INVOICE_KEYWORDS if kw in text_lower)

    core_values = [
        extracted.vendor_name.value,
        extracted.invoice_number.value,
        extracted.invoice_date.value,
        extracted.due_date.value,
        extracted.subtotal.value,
        extracted.tax_amount.value,
        extracted.total_amount.value,
        extracted.amount_due.value,
    ]
    populated_core_count = sum(1 for v in core_values if v is not None and str(v).strip() != "")

    grounded_fields = [
        extracted.vendor_name.verified,
        extracted.vendor_address.verified,
        extracted.tax_id.verified,
        extracted.invoice_number.verified,
        extracted.purchase_order_number.verified,
        extracted.invoice_date.verified,
        extracted.due_date.verified,
        extracted.currency.verified,
        extracted.subtotal.verified,
        extracted.tax_amount.verified,
        extracted.discount_amount.verified,
        extracted.total_amount.verified,
        extracted.amount_due.verified,
    ]
    verified_field_count = sum(1 for flag in grounded_fields if bool(flag))
    verified_line_items = sum(1 for item in extracted.line_items if bool(item.verified))
    matched_detail_count = verified_field_count + verified_line_items

    if keyword_matches == 0 and populated_core_count < 2:
        return (
            False,
            "NOT_AN_INVOICE",
            "Not an Invoice Image",
            "This file does not appear to be an invoice. Please insert a proper invoice image or PDF.",
        )

    if matched_detail_count < 5:
        return (
            False,
            "LOW_CLARITY_INVOICE",
            "Clarity Image Needed",
            (
                f"Only {matched_detail_count} invoice detail(s) matched and important invoice details "
                "did not match clearly. Please upload a clearer invoice image."
            ),
        )

    return True, "", "", ""


def process_and_store_invoice(file_name: str, file_bytes: bytes) -> InvoiceDetailResponse:
    """Validate, block exact duplicates before storage/DB writes, extract, verify, and save."""
    validated = validate_uploaded_file(file_name, file_bytes)
    sb = get_supabase_client()

    existing_by_hash = find_exact_duplicate_invoice(sb, file_hash=validated.file_hash)
    if existing_by_hash:
        _raise_duplicate_invoice_conflict(existing_by_hash)

    processed = process_document(validated.file_bytes, validated.mime_type)
    if not processed.has_usable_text:
        raise HTTPException(
            status_code=422,
            detail="Could not extract readable text from the uploaded invoice.",
        )

    extracted, extract_err = extract_invoice_data(processed.raw_text)
    if extract_err or extracted is None:
        raise HTTPException(
            status_code=502,
            detail=extract_err or "AI extraction failed.",
        )

    is_valid_doc, gate_code, gate_title, gate_msg = _evaluate_invoice_document_gate(
        processed.raw_text, extracted
    )
    if not is_valid_doc:
        raise HTTPException(
            status_code=422,
            detail={
                "code": gate_code,
                "title": gate_title,
                "message": gate_msg,
            },
        )

    raw_discount = _num_to_float(extracted.discount_amount.value)
    normalized_discount = abs(raw_discount) if raw_discount is not None else None

    header_fields = {
        "vendor_name": extracted.vendor_name.value,
        "vendor_address": extracted.vendor_address.value,
        "vendor_tax_id": extracted.tax_id.value,
        "invoice_number": extracted.invoice_number.value,
        "purchase_order_number": extracted.purchase_order_number.value,
        "invoice_date": _date_to_iso(extracted.invoice_date.value),
        "due_date": _date_to_iso(extracted.due_date.value),
        "currency": extracted.currency.value or "USD",
        "subtotal": _num_to_float(extracted.subtotal.value),
        "tax_amount": _num_to_float(extracted.tax_amount.value),
        "discount_amount": normalized_discount,
        "total_amount": _num_to_float(extracted.total_amount.value),
        "amount_due": _num_to_float(extracted.amount_due.value),
    }

    sourced_map = {
        "vendor_name": extracted.vendor_name,
        "vendor_address": extracted.vendor_address,
        "vendor_tax_id": extracted.tax_id,
        "invoice_number": extracted.invoice_number,
        "purchase_order_number": extracted.purchase_order_number,
        "invoice_date": extracted.invoice_date,
        "due_date": extracted.due_date,
        "currency": extracted.currency,
        "subtotal": extracted.subtotal,
        "tax_amount": extracted.tax_amount,
        "discount_amount": extracted.discount_amount,
        "total_amount": extracted.total_amount,
        "amount_due": extracted.amount_due,
    }
    unverified_fields = [
        name
        for name, field in sourced_map.items()
        if field.value is not None and not field.verified
    ]

    line_item_dicts = [
        {
            "description": item.description or "",
            "quantity": _num_to_float(item.quantity),
            "unit_price": _num_to_float(item.unit_price),
            "tax_rate": _num_to_float(item.tax_rate),
            "line_total": _num_to_float(item.line_total),
            "source_quote": item.source_text,
            "verified": item.verified,
        }
        for item in extracted.line_items
    ]

    invoice_id = str(uuid.uuid4())
    field_sources = {
        name: {
            "source_quote": field.source_text,
            "verified": field.verified,
            "warning": field.warning,
        }
        for name, field in sourced_map.items()
    }
    extracted_fields_meta = {
        **header_fields,
        "page_count": processed.page_count,
        "unverified_fields": unverified_fields,
        "line_item_sources": [
            {
                "description": item["description"],
                "source_quote": item["source_quote"],
                "verified": item["verified"],
            }
            for item in line_item_dicts
        ],
    }

    with _INVOICE_INGEST_LOCK:
        existing_match = find_exact_duplicate_invoice(
            sb,
            file_hash=validated.file_hash,
            vendor_name=header_fields["vendor_name"],
            invoice_number=header_fields["invoice_number"],
        )
        if existing_match:
            _raise_duplicate_invoice_conflict(existing_match)

        verification = run_invoice_verification(
            invoice_id=invoice_id,
            file_hash=validated.file_hash,
            invoice_data={**header_fields, "raw_text": processed.raw_text},
            line_items=line_item_dicts,
            unverified_fields=unverified_fields,
        )

        db_status = _map_status_to_db(verification.overall_status, verification.checks)

        storage_path = upload_invoice_file(
            invoice_id=invoice_id,
            file_name=validated.file_name,
            file_bytes=validated.file_bytes,
            mime_type=validated.mime_type,
        )

        invoice_row = {
            "id": invoice_id,
            "file_name": validated.file_name,
            "file_path": storage_path,
            "file_hash": validated.file_hash,
            "mime_type": validated.mime_type,
            "extraction_method": processed.extraction_method,
            "raw_text": processed.raw_text,
            "extracted_fields": extracted_fields_meta,
            "field_sources": field_sources,
            "status": db_status,
            "payment_status": "unpaid",
            **_serialize_header_for_db(header_fields),
        }

        try:
            sb.table("invoices").insert(invoice_row).execute()
        except Exception as exc:
            _cleanup_storage_best_effort(sb, storage_path)
            err_msg = str(exc).lower()
            if "23505" in err_msg or "duplicate key" in err_msg or "unique" in err_msg:
                concurrent_match = find_exact_duplicate_invoice(
                    sb,
                    file_hash=validated.file_hash,
                    vendor_name=header_fields["vendor_name"],
                    invoice_number=header_fields["invoice_number"],
                )
                if concurrent_match:
                    _raise_duplicate_invoice_conflict(concurrent_match)
            raise

    if line_item_dicts:
        db_items = [
            {
                "invoice_id": invoice_id,
                "description": item["description"],
                "quantity": item["quantity"],
                "unit_price": item["unit_price"],
                "tax_rate": item["tax_rate"],
                "line_total": item["line_total"],
            }
            for item in line_item_dicts
        ]
        sb.table("invoice_line_items").insert(db_items).execute()

    _persist_verification_results(sb, invoice_id, verification.checks)
    return get_invoice_detail(invoice_id)


def list_invoices_paginated(
    status: Optional[str] = None,
    payment_status: Optional[str] = None,
    search: Optional[str] = None,
    page: int = 1,
    limit: int = 10,
) -> PaginatedInvoicesResponse:
    """List invoices ordered newest first with server-side filters and pagination."""
    if page < 1:
        raise HTTPException(status_code=422, detail="page must be greater than or equal to 1.")
    if limit < 1 or limit > 100:
        raise HTTPException(status_code=422, detail="limit must be between 1 and 100.")

    normalized_payment = _normalize_payment_status(payment_status)
    normalized_status = (
        _map_status_to_db(status.strip())
        if status and status.strip() and status.strip().lower() != "all"
        else None
    )
    search_term = (search or "").strip().lower()

    sb = get_supabase_client()
    query = (
        sb.table("invoices")
        .select(INVOICE_SUMMARY_COLUMNS)
        .order("created_at", desc=True)
    )
    if normalized_status:
        query = query.eq("status", normalized_status)
    if normalized_payment:
        query = query.eq("payment_status", normalized_payment)

    res = query.execute()
    rows: List[Dict[str, Any]] = [
        {
            **row,
            "payment_status": (row.get("payment_status") or "unpaid").lower(),
        }
        for row in (res.data or [])
    ]

    if search_term:
        rows = [
            row
            for row in rows
            if search_term in (row.get("vendor_name") or "").lower()
            or search_term in (row.get("invoice_number") or "").lower()
            or search_term in (row.get("file_name") or "").lower()
        ]

    total = len(rows)
    total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1
    start = (page - 1) * limit
    end = start + limit
    page_items = rows[start:end]

    return PaginatedInvoicesResponse(
        items=page_items,
        page=page,
        limit=limit,
        total=total,
        total_pages=total_pages,
        has_next=page < total_pages,
        has_prev=page > 1,
    )


def list_invoices(status: Optional[str] = None) -> List[Dict[str, Any]]:
    """List invoices ordered newest first, optionally filtered by status."""
    sb = get_supabase_client()
    query = (
        sb.table("invoices")
        .select(INVOICE_SUMMARY_COLUMNS)
        .order("created_at", desc=True)
    )
    if status and status.strip() and status.strip().lower() != "all":
        query = query.eq("status", _map_status_to_db(status.strip()))
    res = query.execute()
    return [
        {
            **row,
            "payment_status": (row.get("payment_status") or "unpaid").lower(),
        }
        for row in (res.data or [])
    ]


def get_invoice_detail(invoice_id: str) -> InvoiceDetailResponse:
    """Return full invoice details, line items, verification results, and signed preview URL."""
    sb = get_supabase_client()
    inv_res = sb.table("invoices").select("*").eq("id", invoice_id).limit(1).execute()
    if not inv_res.data:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    inv = inv_res.data[0]
    items_res = (
        sb.table("invoice_line_items")
        .select("*")
        .eq("invoice_id", invoice_id)
        .execute()
    )
    logs_res = (
        sb.table("verification_results")
        .select("*")
        .eq("invoice_id", invoice_id)
        .order("created_at")
        .execute()
    )

    storage_path = inv.get("file_path")
    file_url = create_signed_invoice_url(storage_path) if storage_path else None
    extracted_fields = inv.get("extracted_fields") or {}
    field_sources = inv.get("field_sources") or {}

    verification_logs = [
        {
            "id": str(row.get("id", "")),
            "check_name": row.get("check_name", ""),
            "status": row.get("severity", "pass"),
            "severity": row.get("severity", "pass"),
            "message": row.get("message", ""),
            "related_invoice_id": row.get("related_invoice_id"),
            "created_at": str(row.get("created_at", "")),
        }
        for row in (logs_res.data or [])
    ]

    return InvoiceDetailResponse(
        id=str(inv["id"]),
        file_name=inv["file_name"],
        file_url=file_url,
        mime_type=inv.get("mime_type"),
        status=inv.get("status", "Ready for Review"),
        payment_status=(inv.get("payment_status") or "unpaid").lower(),
        vendor_name=inv.get("vendor_name"),
        vendor_tax_id=extracted_fields.get("vendor_tax_id"),
        invoice_number=inv.get("invoice_number"),
        purchase_order_number=inv.get("purchase_order_number"),
        invoice_date=str(inv["invoice_date"]) if inv.get("invoice_date") else None,
        due_date=str(inv["due_date"]) if inv.get("due_date") else None,
        currency=inv.get("currency") or "USD",
        subtotal=_num_to_float(inv.get("subtotal")),
        tax_amount=_num_to_float(inv.get("tax_amount")),
        discount_amount=_num_to_float(extracted_fields.get("discount_amount")),
        total_amount=_num_to_float(inv.get("total_amount")),
        reviewer_notes=extracted_fields.get("reviewer_notes"),
        reviewed_at=extracted_fields.get("reviewed_at"),
        extracted_json={
            "extracted_fields": extracted_fields,
            "field_sources": field_sources,
            "raw_text": inv.get("raw_text"),
            "extraction_method": inv.get("extraction_method"),
        },
        line_items=items_res.data or [],
        verification_logs=verification_logs,
        created_at=str(inv["created_at"]),
        updated_at=str(inv["updated_at"] or inv["created_at"]),
    )


def update_invoice_payment_status(
    invoice_id: str,
    payment_status: str,
) -> InvoiceDetailResponse:
    """Update payment_status ('unpaid' | 'paid'), enforcing Approved status to mark Paid."""
    target_payment_status = _normalize_payment_status(payment_status)
    if target_payment_status is None:
        raise HTTPException(
            status_code=422,
            detail="payment_status is required and must be 'unpaid' or 'paid'.",
        )

    sb = get_supabase_client()
    inv_res = (
        sb.table("invoices")
        .select("id, status, payment_status")
        .eq("id", invoice_id)
        .limit(1)
        .execute()
    )
    if not inv_res.data:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    inv = inv_res.data[0]
    current_review_status = (inv.get("status") or "").strip()
    current_payment_status = (inv.get("payment_status") or "unpaid").strip().lower()

    if target_payment_status == "paid" and current_review_status.lower() != "approved":
        raise HTTPException(
            status_code=400,
            detail=(
                f"Only Approved invoices can be marked as Paid. "
                f"Current review status is '{current_review_status}'."
            ),
        )

    now_iso = datetime.now(timezone.utc).isoformat()
    if current_payment_status != target_payment_status:
        try:
            sb.table("review_actions").insert(
                {
                    "invoice_id": invoice_id,
                    "action_type": "payment_status_change",
                    "field_name": "payment_status",
                    "old_value": current_payment_status,
                    "new_value": target_payment_status,
                    "reason": None,
                }
            ).execute()
        except Exception:
            pass

    sb.table("invoices").update(
        {
            "payment_status": target_payment_status,
            "updated_at": now_iso,
        }
    ).eq("id", invoice_id).execute()

    return get_invoice_detail(invoice_id)


def apply_human_review(invoice_id: str, payload: HumanReviewRequest) -> InvoiceDetailResponse:
    """Apply human field/line-item edits, re-verify deterministically, enforce approval gates, and audit."""
    sb = get_supabase_client()
    inv_res = sb.table("invoices").select("*").eq("id", invoice_id).limit(1).execute()
    if not inv_res.data:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    inv = inv_res.data[0]
    current_status = inv.get("status", "Ready for Review")
    old_extracted_fields: Dict[str, Any] = dict(inv.get("extracted_fields") or {})
    extracted_fields: Dict[str, Any] = dict(old_extracted_fields)
    unverified_fields: List[str] = list(extracted_fields.get("unverified_fields") or [])

    normalized_payload_discount = (
        abs(payload.discount_amount)
        if payload.discount_amount is not None
        else None
    )
    resolved_discount = (
        normalized_payload_discount
        if normalized_payload_discount is not None
        else extracted_fields.get("discount_amount")
    )

    updated_header = {
        "vendor_name": payload.vendor_name if payload.vendor_name is not None else inv.get("vendor_name"),
        "vendor_tax_id": (
            payload.vendor_tax_id
            if payload.vendor_tax_id is not None
            else extracted_fields.get("vendor_tax_id")
        ),
        "invoice_number": payload.invoice_number if payload.invoice_number is not None else inv.get("invoice_number"),
        "purchase_order_number": (
            payload.purchase_order_number
            if payload.purchase_order_number is not None
            else inv.get("purchase_order_number")
        ),
        "invoice_date": payload.invoice_date if payload.invoice_date is not None else inv.get("invoice_date"),
        "due_date": payload.due_date if payload.due_date is not None else inv.get("due_date"),
        "currency": payload.currency if payload.currency is not None else inv.get("currency"),
        "subtotal": payload.subtotal if payload.subtotal is not None else inv.get("subtotal"),
        "tax_amount": payload.tax_amount if payload.tax_amount is not None else inv.get("tax_amount"),
        "discount_amount": resolved_discount,
        "total_amount": payload.total_amount if payload.total_amount is not None else inv.get("total_amount"),
        "amount_due": inv.get("amount_due"),
    }

    edited_fields = payload.model_dump(
        exclude={"status", "reviewer_notes", "line_items", "override_critical", "override_reason"},
        exclude_none=True,
    )
    if "discount_amount" in edited_fields and normalized_payload_discount is not None:
        edited_fields["discount_amount"] = normalized_payload_discount

    remaining_unverified = [f for f in unverified_fields if f not in edited_fields]
    extracted_fields["unverified_fields"] = remaining_unverified
    if payload.vendor_tax_id is not None:
        extracted_fields["vendor_tax_id"] = payload.vendor_tax_id
    if normalized_payload_discount is not None:
        extracted_fields["discount_amount"] = normalized_payload_discount

    if payload.line_items is not None:
        new_items = [
            {
                "invoice_id": invoice_id,
                "description": item.description or "",
                "quantity": _num_to_float(item.quantity),
                "unit_price": _num_to_float(item.unit_price),
                "tax_rate": _num_to_float(item.tax_rate),
                "line_total": _num_to_float(item.line_total),
            }
            for item in payload.line_items
        ]
        current_items = new_items
    else:
        items_res = (
            sb.table("invoice_line_items")
            .select("*")
            .eq("invoice_id", invoice_id)
            .execute()
        )
        current_items = items_res.data or []
        new_items = None

    # 1. Re-run deterministic verification in memory BEFORE any database write
    verification = run_invoice_verification(
        invoice_id=invoice_id,
        file_hash=inv["file_hash"],
        invoice_data={**updated_header, "raw_text": inv.get("raw_text")},
        line_items=current_items,
        unverified_fields=remaining_unverified,
    )

    critical_failures = [
        c for c in verification.checks if _map_severity_to_db(c.status) == "critical"
    ]
    requested_db_status = (
        _map_status_to_db(payload.status, verification.checks) if payload.status else None
    )

    # 2. Enforce status transition & approval gates BEFORE persisting edits or status
    if current_status == "Rejected" and requested_db_status == "Approved":
        if not payload.override_critical:
            raise HTTPException(
                status_code=409,
                detail={
                    "code": "REJECTED_REAPPROVAL_BLOCKED",
                    "title": "Re-Approval Blocked",
                    "message": (
                        "A previously Rejected invoice cannot be directly Approved. "
                        "Reopen it to 'Ready for Review' with reviewer notes first, or use a Policy Override."
                    ),
                    "failing_checks": [],
                },
            )
        reason_clean = (payload.override_reason or "").strip()
        if len(reason_clean) < 5:
            raise HTTPException(
                status_code=422,
                detail="Re-approving a Rejected invoice via override requires an override reason of at least 5 characters.",
            )

    if current_status == "Rejected" and requested_db_status in ("Ready for Review", "Needs Attention"):
        if not (payload.reviewer_notes or "").strip():
            raise HTTPException(
                status_code=422,
                detail="Reopening a Rejected invoice requires reviewer audit notes explaining why it is being reopened.",
            )

    override_applied = False
    if requested_db_status == "Approved" and critical_failures:
        if not payload.override_critical:
            failing_checks_payload = [
                {
                    "check_name": c.check_name,
                    "title": CHECK_LABELS.get(
                        c.check_name, c.check_name.replace("_", " ").title()
                    ),
                    "severity": _map_severity_to_db(c.status),
                    "message": c.message,
                    "details": c.details,
                }
                for c in critical_failures
            ]
            raise HTTPException(
                status_code=409,
                detail={
                    "code": "APPROVAL_BLOCKED",
                    "title": "Approval Blocked",
                    "message": "This invoice cannot be approved yet because some verification checks have failed.",
                    "failing_checks": failing_checks_payload,
                },
            )
        reason_clean = (payload.override_reason or "").strip()
        if len(reason_clean) < 5:
            raise HTTPException(
                status_code=422,
                detail="Overriding critical verification failures requires an override justification of at least 5 characters.",
            )
        override_applied = True
    elif current_status == "Rejected" and requested_db_status == "Approved" and payload.override_critical:
        override_applied = True

    final_status = (
        requested_db_status
        if requested_db_status is not None
        else _map_status_to_db(verification.overall_status, verification.checks)
    )

    now_iso = datetime.now(timezone.utc).isoformat()
    extracted_fields["reviewed_at"] = now_iso
    if payload.reviewer_notes is not None:
        extracted_fields["reviewer_notes"] = payload.reviewer_notes

    # 3. Persist review_actions first with best-effort compensating rollback on subsequent write failure
    audit_rows: List[Dict[str, Any]] = []
    for field_name, new_val in edited_fields.items():
        old_val = inv.get(field_name) if field_name in inv else old_extracted_fields.get(field_name)
        audit_rows.append(
            {
                "invoice_id": invoice_id,
                "action_type": "field_edit",
                "field_name": field_name,
                "old_value": str(old_val) if old_val is not None else None,
                "new_value": str(new_val),
                "reason": payload.reviewer_notes,
            }
        )
    if new_items is not None:
        audit_rows.append(
            {
                "invoice_id": invoice_id,
                "action_type": "line_items_edit",
                "field_name": "line_items",
                "old_value": None,
                "new_value": f"{len(new_items)} items",
                "reason": payload.reviewer_notes,
            }
        )
    if override_applied:
        bypassed_names = ", ".join(c.check_name for c in critical_failures) or "rejected_status"
        audit_rows.append(
            {
                "invoice_id": invoice_id,
                "action_type": "critical_override",
                "field_name": bypassed_names,
                "old_value": current_status,
                "new_value": "Approved (Override)",
                "reason": (payload.override_reason or "").strip(),
            }
        )
    if payload.status:
        audit_rows.append(
            {
                "invoice_id": invoice_id,
                "action_type": "status_change",
                "field_name": "status",
                "old_value": current_status,
                "new_value": final_status,
                "reason": (
                    (payload.override_reason or "").strip()
                    if override_applied
                    else payload.reviewer_notes
                ),
            }
        )

    inserted_audit_ids: List[str] = []
    if audit_rows:
        try:
            audit_res = sb.table("review_actions").insert(audit_rows).execute()
            inserted_audit_ids = [str(r["id"]) for r in (audit_res.data or []) if r.get("id")]
        except Exception as exc:
            raise HTTPException(
                status_code=500,
                detail=f"Failed to persist audit trail; invoice update aborted: {exc}",
            ) from exc

    try:
        if new_items is not None:
            sb.table("invoice_line_items").delete().eq("invoice_id", invoice_id).execute()
            if new_items:
                sb.table("invoice_line_items").insert(new_items).execute()

        _persist_verification_results(sb, invoice_id, verification.checks)

        update_payload = {
            **_serialize_header_for_db(updated_header),
            "status": final_status,
            "updated_at": now_iso,
            "extracted_fields": extracted_fields,
        }
        sb.table("invoices").update(update_payload).eq("id", invoice_id).execute()
    except Exception as exc:
        if inserted_audit_ids:
            try:
                sb.table("review_actions").delete().in_("id", inserted_audit_ids).execute()
            except Exception:
                pass
        raise HTTPException(
            status_code=500,
            detail=f"Failed to commit invoice review changes: {exc}",
        ) from exc

    return get_invoice_detail(invoice_id)


def delete_invoice(invoice_id: str) -> None:
    """Delete an invoice (cascades line items, results & actions) and remove its file from Storage."""
    settings = get_settings()
    sb = get_supabase_client()

    inv_res = (
        sb.table("invoices")
        .select("id, file_path")
        .eq("id", invoice_id)
        .limit(1)
        .execute()
    )
    if not inv_res.data:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    storage_path = inv_res.data[0].get("file_path")
    sb.table("invoices").delete().eq("id", invoice_id).execute()

    if storage_path:
        try:
            sb.storage.from_(settings.SUPABASE_INVOICES_BUCKET).remove([storage_path])
        except Exception:
            pass