from decimal import Decimal
from unittest.mock import MagicMock, patch
import pytest
from fastapi import HTTPException

from app.services.llm_extractor import extract_invoice_data
from app.services.verification_engine import run_invoice_verification
from app.services.invoice_service import apply_human_review
from app.schemas.invoice import HumanReviewRequest


def _mock_supabase_no_dups():
    sb = MagicMock()
    table = MagicMock()
    table.select.return_value = table
    table.eq.return_value = table
    table.ilike.return_value = table
    table.neq.return_value = table
    table.order.return_value = table
    table.limit.return_value = table
    table.execute.return_value = MagicMock(data=[])
    sb.table.return_value = table
    return sb


def _base_invoice(subtotal="2176.00", discount=None, tax="157.50", total="2257.50", raw_text=""):
    return {
        "vendor_name": "BLUEPEAK TECHNOLOGY & OFFICE SYSTEMS",
        "invoice_number": "BP-2026-04782",
        "invoice_date": "2026-12-06",
        "due_date": "2027-01-05",
        "subtotal": subtotal,
        "discount_amount": discount,
        "tax_amount": tax,
        "total_amount": total,
        "raw_text": raw_text,
    }


def _check_map(summary):
    return {c.check_name: c for c in summary.checks}


@patch("app.services.verification_engine.get_supabase_client", side_effect=_mock_supabase_no_dups)
def test_1_invoice_with_no_discount(_mock_sb):
    raw = "Subtotal $1000.00\nSales Tax $80.00\nTotal Due $1080.00"
    res = run_invoice_verification(
        "id-1",
        "hash-1",
        _base_invoice(subtotal="1000.00", discount=None, tax="80.00", total="1080.00", raw_text=raw),
        [{"quantity": 1, "unit_price": 1000, "line_total": 1000}],
    )
    checks = _check_map(res)
    assert checks["grand_total_math"].status == "pass"
    assert "discount_extraction" not in checks
    assert res.overall_status == "verified"


@patch("app.services.verification_engine.get_supabase_client", side_effect=_mock_supabase_no_dups)
def test_2_invoice_with_explicit_zero_discount(_mock_sb):
    raw = "Subtotal $1000.00\nDiscount $0.00\nSales Tax $80.00\nTotal Due $1080.00"
    llm_payload = """{
      "vendor_name": {"value": "Acme", "source_text": "Acme"},
      "invoice_number": {"value": "INV-2", "source_text": "INV-2"},
      "invoice_date": {"value": "2026-12-06", "source_text": "2026-12-06"},
      "subtotal": {"value": 1000.00, "source_text": "Subtotal $1000.00"},
      "discount_amount": {"value": 0.00, "source_text": "Discount $0.00"},
      "tax_amount": {"value": 80.00, "source_text": "Sales Tax $80.00"},
      "total_amount": {"value": 1080.00, "source_text": "Total Due $1080.00"},
      "line_items": []
    }"""
    with patch("app.services.llm_extractor.call_groq_json", return_value=llm_payload):
        ext, err = extract_invoice_data("Acme\nINV-2\n2026-12-06\n" + raw)
    assert err is None
    assert ext.discount_amount.value == Decimal("0.00")
    assert ext.discount_amount.verified is True

    res = run_invoice_verification(
        "id-2",
        "hash-2",
        _base_invoice(subtotal="1000.00", discount=0.0, tax="80.00", total="1080.00", raw_text=raw),
        [],
    )
    assert _check_map(res)["grand_total_math"].status == "pass"
    assert "discount_extraction" not in _check_map(res)


@patch("app.services.verification_engine.get_supabase_client", side_effect=_mock_supabase_no_dups)
def test_3_and_5_bluepeak_76_discount_with_tax(_mock_sb):
    raw = (
        "BLUEPEAK TECHNOLOGY & OFFICE SYSTEMS\nBP-2026-04782\n2026-12-06\n"
        "Subtotal $2,176.00\nDiscount -$76.00\nTaxable Amount $2,100.00\n"
        "Sales Tax (7.5%) $157.50\nTOTAL DUE $2,257.50"
    )
    llm_payload = """{
      "vendor_name": {"value": "BLUEPEAK TECHNOLOGY & OFFICE SYSTEMS", "source_text": "BLUEPEAK TECHNOLOGY & OFFICE SYSTEMS"},
      "invoice_number": {"value": "BP-2026-04782", "source_text": "BP-2026-04782"},
      "invoice_date": {"value": "2026-12-06", "source_text": "2026-12-06"},
      "subtotal": {"value": 2176.00, "source_text": "Subtotal $2,176.00"},
      "discount_amount": {"value": -76.00, "source_text": "Discount -$76.00"},
      "tax_amount": {"value": 157.50, "source_text": "Sales Tax (7.5%) $157.50"},
      "total_amount": {"value": 2257.50, "source_text": "TOTAL DUE $2,257.50"},
      "line_items": []
    }"""
    with patch("app.services.llm_extractor.call_groq_json", return_value=llm_payload):
        ext, err = extract_invoice_data(raw)
    assert err is None
    assert ext.discount_amount.value == Decimal("76.00")
    assert ext.discount_amount.verified is True

    for disc_val in (76.0, -76.0):
        res = run_invoice_verification(
            "id-3",
            "hash-3",
            _base_invoice(subtotal="2176.00", discount=disc_val, tax="157.50", total="2257.50", raw_text=raw),
            [
                {"quantity": 5, "unit_price": 185, "line_total": 925},
                {"quantity": 3, "unit_price": 320, "line_total": 960},
                {"quantity": 6, "unit_price": 48.5, "line_total": 291},
            ],
        )
        checks = _check_map(res)
        assert checks["line_item_math"].status == "pass"
        assert checks["subtotal_math"].status == "pass"
        assert checks["grand_total_math"].status == "pass"
        assert res.overall_status == "verified"


@patch("app.services.verification_engine.get_supabase_client", side_effect=_mock_supabase_no_dups)
def test_4_percentage_discount_invoice(_mock_sb):
    raw = "Subtotal $500.00\nPromotional Discount (10%): -$50.00\nTax $45.00\nTotal $495.00"
    res = run_invoice_verification(
        "id-4",
        "hash-4",
        _base_invoice(subtotal="500.00", discount=50.0, tax="45.00", total="495.00", raw_text=raw),
        [],
    )
    assert _check_map(res)["grand_total_math"].status == "pass"


@patch("app.services.verification_engine.get_supabase_client", side_effect=_mock_supabase_no_dups)
def test_6_missing_or_unreadable_discount_not_confused_with_zero(_mock_sb):
    raw = "Subtotal $2176.00\nDiscount [illegible]\nSales Tax $157.50\nTOTAL DUE $2257.50"
    res = run_invoice_verification(
        "id-6",
        "hash-6",
        _base_invoice(subtotal="2176.00", discount=None, tax="157.50", total="2257.50", raw_text=raw),
        [],
    )
    checks = _check_map(res)
    assert checks["discount_extraction"].status == "warning"
    assert checks["grand_total_math"].status == "fail"
    assert res.overall_status == "flagged"

    sb = _mock_supabase_no_dups()
    sb.table.return_value.execute.return_value = MagicMock(
        data=[{
            "id": "id-6",
            "file_hash": "hash-6",
            "status": "Needs Attention",
            "vendor_name": "BLUEPEAK",
            "invoice_number": "BP-2026-04782",
            "invoice_date": "2026-12-06",
            "subtotal": 2176.0,
            "tax_amount": 157.5,
            "total_amount": 2257.5,
            "raw_text": raw,
            "extracted_fields": {},
        }]
    )
    with patch("app.services.invoice_service.get_supabase_client", return_value=sb):
        with pytest.raises(HTTPException) as exc:
            apply_human_review("id-6", HumanReviewRequest(status="approved"))
        assert exc.value.status_code == 409
