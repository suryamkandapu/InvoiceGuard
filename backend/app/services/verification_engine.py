import re
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any, Dict, List, Optional
from app.database.supabase_client import get_supabase_client

TOLERANCE = Decimal("0.02")


@dataclass
class VerificationCheck:
    check_name: str
    status: str  # "pass" | "warning" | "fail"
    message: str
    details: Dict[str, Any]


@dataclass
class VerificationSummary:
    overall_status: str  # "verified" | "needs_review" | "flagged"
    checks: List[VerificationCheck]


def _to_decimal(val: Any) -> Optional[Decimal]:
    if val is None or val == "":
        return None
    try:
        return Decimal(str(val))
    except Exception:
        return None


def _to_date(val: Any) -> Optional[date]:
    if val is None or val == "":
        return None
    if isinstance(val, date):
        return val
    try:
        return date.fromisoformat(str(val)[:10])
    except Exception:
        return None


def run_invoice_verification(
    invoice_id: str,
    file_hash: str,
    invoice_data: Dict[str, Any],
    line_items: List[Dict[str, Any]],
    unverified_fields: Optional[List[str]] = None,
) -> VerificationSummary:
    """Execute deterministic financial, date, grounding, and duplicate checks on an invoice."""
    checks: List[VerificationCheck] = []

    vendor_name = (invoice_data.get("vendor_name") or "").strip()
    invoice_number = (invoice_data.get("invoice_number") or "").strip()
    invoice_date = _to_date(invoice_data.get("invoice_date"))
    due_date = _to_date(invoice_data.get("due_date"))
    subtotal = _to_decimal(invoice_data.get("subtotal"))
    tax_amount = _to_decimal(invoice_data.get("tax_amount"))
    raw_discount = _to_decimal(invoice_data.get("discount_amount"))
    discount_amount = abs(raw_discount) if raw_discount is not None else None
    total_amount = _to_decimal(invoice_data.get("total_amount"))
    raw_text = (invoice_data.get("raw_text") or "").strip()

    # 1. Mandatory Fields Check
    missing: List[str] = []
    if not vendor_name:
        missing.append("vendor_name")
    if not invoice_number:
        missing.append("invoice_number")
    if not invoice_date:
        missing.append("invoice_date")
    if total_amount is None:
        missing.append("total_amount")

    if missing:
        checks.append(
            VerificationCheck(
                check_name="required_fields",
                status="fail",
                message=f"Missing required invoice fields: {', '.join(missing)}.",
                details={"missing_fields": missing},
            )
        )
    else:
        checks.append(
            VerificationCheck(
                check_name="required_fields",
                status="pass",
                message="All mandatory invoice fields are present.",
                details={},
            )
        )

    # 2. Source Grounding Audit
    unverified = unverified_fields or []
    if unverified:
        checks.append(
            VerificationCheck(
                check_name="source_verification",
                status="warning",
                message=f"Fields not matched verbatim in document text: {', '.join(unverified)}.",
                details={"unverified_fields": unverified},
            )
        )
    else:
        checks.append(
            VerificationCheck(
                check_name="source_verification",
                status="pass",
                message="All extracted fields were verified against the source document text.",
                details={},
            )
        )

    # 3. Line Item Arithmetic Check
    line_errors: List[Dict[str, Any]] = []
    computed_line_sum = Decimal("0.00")
    has_line_totals = False

    for idx, item in enumerate(line_items, start=1):
        qty = _to_decimal(item.get("quantity"))
        unit_price = _to_decimal(item.get("unit_price"))
        line_total = _to_decimal(item.get("line_total"))

        if line_total is not None:
            computed_line_sum += line_total
            has_line_totals = True

        if qty is not None and unit_price is not None and line_total is not None:
            expected = (qty * unit_price).quantize(Decimal("0.01"))
            diff = abs(expected - line_total)
            if diff > TOLERANCE:
                line_errors.append(
                    {
                        "line": idx,
                        "description": item.get("description"),
                        "expected": str(expected),
                        "actual": str(line_total),
                        "difference": str(diff),
                    }
                )

    if line_errors:
        checks.append(
            VerificationCheck(
                check_name="line_item_math",
                status="fail",
                message=f"{len(line_errors)} line item(s) have quantity × unit price mismatches.",
                details={"mismatches": line_errors},
            )
        )
    elif line_items:
        checks.append(
            VerificationCheck(
                check_name="line_item_math",
                status="pass",
                message=f"All {len(line_items)} line item calculations match within tolerance.",
                details={},
            )
        )

    # 4. Subtotal Reconciliation Check
    if subtotal is not None and has_line_totals:
        sub_diff = abs(computed_line_sum - subtotal)
        if sub_diff > TOLERANCE:
            checks.append(
                VerificationCheck(
                    check_name="subtotal_math",
                    status="fail",
                    message=f"Line items sum ({computed_line_sum}) does not match subtotal ({subtotal}).",
                    details={
                        "computed_sum": str(computed_line_sum),
                        "subtotal": str(subtotal),
                        "difference": str(sub_diff),
                    },
                )
            )
        else:
            checks.append(
                VerificationCheck(
                    check_name="subtotal_math",
                    status="pass",
                    message="Line items sum matches invoice subtotal.",
                    details={"subtotal": str(subtotal)},
                )
            )

    # 4b. Unreadable / Missing Discount Detection
    if discount_amount is None and raw_text:
        if re.search(
            r"\b(discount|rebate|promotional\s+credit|allowance)\b",
            raw_text,
            re.IGNORECASE,
        ):
            checks.append(
                VerificationCheck(
                    check_name="discount_extraction",
                    status="warning",
                    message=(
                        "Document references a discount, but no discount amount was extracted. "
                        "Verify whether a discount applies before approving."
                    ),
                    details={"discount_extracted": False},
                )
            )

    # 5. Grand Total Reconciliation Check
    if total_amount is not None and (subtotal is not None or has_line_totals):
        base = subtotal if subtotal is not None else computed_line_sum
        tax = tax_amount if tax_amount is not None else Decimal("0.00")
        discount = discount_amount if discount_amount is not None else Decimal("0.00")
        expected_total = base + tax - discount
        total_diff = abs(expected_total - total_amount)

        if total_diff > TOLERANCE:
            checks.append(
                VerificationCheck(
                    check_name="grand_total_math",
                    status="fail",
                    message=(
                        f"Computed total ({expected_total}) differs from invoice total "
                        f"({total_amount}) by {total_diff}."
                    ),
                    details={
                        "base": str(base),
                        "tax": str(tax),
                        "discount": str(discount),
                        "expected_total": str(expected_total),
                        "actual_total": str(total_amount),
                        "difference": str(total_diff),
                    },
                )
            )
        else:
            checks.append(
                VerificationCheck(
                    check_name="grand_total_math",
                    status="pass",
                    message="Subtotal, tax, and discounts reconcile cleanly with total amount.",
                    details={"total_amount": str(total_amount)},
                )
            )

    # 6. Date Order Check
    if invoice_date and due_date:
        if due_date < invoice_date:
            checks.append(
                VerificationCheck(
                    check_name="date_order",
                    status="fail",
                    message=f"Due date ({due_date}) is earlier than invoice date ({invoice_date}).",
                    details={"invoice_date": str(invoice_date), "due_date": str(due_date)},
                )
            )
        else:
            checks.append(
                VerificationCheck(
                    check_name="date_order",
                    status="pass",
                    message="Invoice date and due date order is valid.",
                    details={"invoice_date": str(invoice_date), "due_date": str(due_date)},
                )
            )

    # 7. Duplicate Detection (Exact File Hash & Vendor+Invoice#)
    sb = get_supabase_client()
    dup_by_hash = (
        sb.table("invoices")
        .select("id, file_name, invoice_number, vendor_name")
        .eq("file_hash", file_hash)
        .neq("id", invoice_id)
        .limit(1)
        .execute()
    )

    dup_by_number = None
    if vendor_name and invoice_number:
        dup_by_number = (
            sb.table("invoices")
            .select("id, file_name, invoice_number, vendor_name")
            .ilike("vendor_name", vendor_name)
            .ilike("invoice_number", invoice_number)
            .neq("id", invoice_id)
            .limit(1)
            .execute()
        )

    if dup_by_hash.data:
        match = dup_by_hash.data[0]
        checks.append(
            VerificationCheck(
                check_name="duplicate_check",
                status="fail",
                message=f"Exact duplicate file already uploaded as '{match['file_name']}'.",
                details={"duplicate_invoice_id": match["id"], "match_type": "file_hash"},
            )
        )
    elif dup_by_number and dup_by_number.data:
        match = dup_by_number.data[0]
        checks.append(
            VerificationCheck(
                check_name="duplicate_check",
                status="fail",
                message=(
                    f"Potential duplicate invoice: '{invoice_number}' from '{vendor_name}' "
                    f"already exists ({match['file_name']})."
                ),
                details={"duplicate_invoice_id": match["id"], "match_type": "vendor_invoice_number"},
            )
        )
    else:
        checks.append(
            VerificationCheck(
                check_name="duplicate_check",
                status="pass",
                message="No duplicate file hash or vendor invoice number detected.",
                details={},
            )
        )

    # Compute overall status
    statuses = {c.status for c in checks}
    if "fail" in statuses:
        overall_status = "flagged"
    elif "warning" in statuses:
        overall_status = "needs_review"
    else:
        overall_status = "verified"

    return VerificationSummary(overall_status=overall_status, checks=checks)