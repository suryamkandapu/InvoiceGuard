from decimal import Decimal
import io
import json
from pathlib import Path
from unittest.mock import MagicMock, patch
import fitz
from PIL import Image, ImageDraw
import pytest
from fastapi import HTTPException

from app.config import get_settings
from app.services.document_processor import process_document
from app.services.llm_extractor import extract_invoice_data
from app.services.verification_engine import run_invoice_verification
from app.utils.file_validator import validate_uploaded_file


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


def _make_valid_pdf_bytes() -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Sample Invoice")
    data = doc.tobytes()
    doc.close()
    return data


def test_northstar_amount_due_maps_to_total_amount_and_preserves_subtotal_discrepancy():
    raw_text = (
        "NORTHSTAR FACILITIES SUPPLY CO.\n"
        "Invoice Number: NS-2026-1207\n"
        "Invoice Date: December 7, 2026\n"
        "Due Date: January 6, 2027\n"
        "Ergonomic visitor chairs 4 $185.00 $740.00\n"
        "Adjustable workstation desks 2 $325.00 $650.00\n"
        "LED task lamps 5 $42.00 $210.00\n"
        "Cable management kits 6 $31.50 $189.00\n"
        "Printed Subtotal: $1,785.50\n"
        "Discount: $0.00\n"
        "Sales Tax (8%): $142.84\n"
        "AMOUNT DUE: $1,928.34"
    )
    payload = """{
      "vendor_name": {"value": "NORTHSTAR FACILITIES SUPPLY CO.", "source_text": "NORTHSTAR FACILITIES SUPPLY CO."},
      "invoice_number": {"value": "NS-2026-1207", "source_text": "Invoice Number: NS-2026-1207"},
      "invoice_date": {"value": "2026-12-07", "source_text": "Invoice Date: December 7, 2026"},
      "due_date": {"value": "2027-01-06", "source_text": "Due Date: January 6, 2027"},
      "currency": {"value": "USD", "source_text": "$1,928.34"},
      "subtotal": {"value": 1785.50, "source_text": "Printed Subtotal: $1,785.50"},
      "discount_amount": {"value": 0.00, "source_text": "Discount: $0.00"},
      "tax_amount": {"value": 142.84, "source_text": "Sales Tax (8%): $142.84"},
      "total_amount": {"value": null, "source_text": null},
      "amount_due": {"value": 1928.34, "source_text": "AMOUNT DUE: $1,928.34"},
      "line_items": [
        {"description": "Ergonomic visitor chairs", "quantity": 4, "unit_price": 185.00, "line_total": 740.00, "source_text": "Ergonomic visitor chairs 4 $185.00 $740.00"},
        {"description": "Adjustable workstation desks", "quantity": 2, "unit_price": 325.00, "line_total": 650.00, "source_text": "Adjustable workstation desks 2 $325.00 $650.00"},
        {"description": "LED task lamps", "quantity": 5, "unit_price": 42.00, "line_total": 210.00, "source_text": "LED task lamps 5 $42.00 $210.00"},
        {"description": "Cable management kits", "quantity": 6, "unit_price": 31.50, "line_total": 189.00, "source_text": "Cable management kits 6 $31.50 $189.00"}
      ]
    }"""

    with patch("app.services.llm_extractor.call_groq_json", return_value=payload):
        extracted, err = extract_invoice_data(raw_text)

    assert err is None
    assert extracted is not None
    assert extracted.total_amount.value == Decimal("1928.34")
    assert extracted.total_amount.verified is True
    assert extracted.total_amount.source_text == "AMOUNT DUE: $1,928.34"

    with patch("app.services.verification_engine.get_supabase_client", side_effect=_mock_supabase_no_dups):
        summary = run_invoice_verification(
            invoice_id="inv-northstar-1",
            file_hash="hash-northstar-1",
            invoice_data={
                "vendor_name": extracted.vendor_name.value,
                "invoice_number": extracted.invoice_number.value,
                "invoice_date": str(extracted.invoice_date.value),
                "due_date": str(extracted.due_date.value),
                "subtotal": float(extracted.subtotal.value),
                "discount_amount": float(extracted.discount_amount.value),
                "tax_amount": float(extracted.tax_amount.value),
                "total_amount": float(extracted.total_amount.value),
                "raw_text": raw_text,
            },
            line_items=[
                {"description": "Ergonomic visitor chairs", "quantity": 4, "unit_price": 185.0, "line_total": 740.0},
                {"description": "Adjustable workstation desks", "quantity": 2, "unit_price": 325.0, "line_total": 650.0},
                {"description": "LED task lamps", "quantity": 5, "unit_price": 42.0, "line_total": 210.0},
                {"description": "Cable management kits", "quantity": 6, "unit_price": 31.5, "line_total": 189.0},
            ],
            unverified_fields=[],
        )

    by_name = {c.check_name: c for c in summary.checks}
    assert by_name["required_fields"].status == "pass"
    assert by_name["source_verification"].status == "pass"
    assert by_name["line_item_math"].status == "pass"
    assert by_name["subtotal_math"].status == "fail"
    assert by_name["subtotal_math"].details["difference"] == "3.50"
    assert by_name["grand_total_math"].status == "pass"
    assert summary.overall_status == "flagged"


def test_competing_totals_are_not_guessed():
    raw_text = (
        "VENDOR CO\nINV-99\n2026-12-07\n"
        "Subtotal $500.00\nTax $40.00\n"
        "Balance Due: $540.00\nAmount Due: $610.00"
    )
    payload = """{
      "vendor_name": {"value": "VENDOR CO", "source_text": "VENDOR CO"},
      "invoice_number": {"value": "INV-99", "source_text": "INV-99"},
      "invoice_date": {"value": "2026-12-07", "source_text": "2026-12-07"},
      "subtotal": {"value": 500.00, "source_text": "Subtotal $500.00"},
      "tax_amount": {"value": 40.00, "source_text": "Tax $40.00"},
      "total_amount": {"value": null, "source_text": null},
      "amount_due": {"value": 610.00, "source_text": "Amount Due: $610.00"},
      "line_items": []
    }"""

    with patch("app.services.llm_extractor.call_groq_json", return_value=payload):
        extracted, err = extract_invoice_data(raw_text)

    assert err is None
    assert extracted is not None
    assert extracted.total_amount.value is None
    assert extracted.total_amount.verified is False
    assert extracted.total_amount.warning is not None


def test_missing_total_is_not_fabricated_from_subtotal_and_tax():
    raw_text = "VENDOR CO\nINV-100\n2026-12-07\nSubtotal $200.00\nTax $20.00"
    payload = """{
      "vendor_name": {"value": "VENDOR CO", "source_text": "VENDOR CO"},
      "invoice_number": {"value": "INV-100", "source_text": "INV-100"},
      "invoice_date": {"value": "2026-12-07", "source_text": "2026-12-07"},
      "subtotal": {"value": 200.00, "source_text": "Subtotal $200.00"},
      "tax_amount": {"value": 20.00, "source_text": "Tax $20.00"},
      "total_amount": {"value": null, "source_text": null},
      "amount_due": {"value": null, "source_text": null},
      "line_items": []
    }"""

    with patch("app.services.llm_extractor.call_groq_json", return_value=payload):
        extracted, err = extract_invoice_data(raw_text)

    assert err is None
    assert extracted is not None
    assert extracted.total_amount.value is None


def test_upload_limit_10mb_and_corrupted_file_checks():
    settings = get_settings()
    assert settings.MAX_UPLOAD_SIZE_MB == 10

    valid_pdf = _make_valid_pdf_bytes()
    validated = validate_uploaded_file("valid.pdf", valid_pdf)
    assert validated.mime_type == "application/pdf"

    oversized = b"%PDF-1.4\n" + (b"0" * (10 * 1024 * 1024 + 1))
    with pytest.raises(HTTPException) as exc_size:
        validate_uploaded_file("too_big.pdf", oversized)
    assert exc_size.value.status_code == 413

    with pytest.raises(HTTPException) as exc_type:
        validate_uploaded_file("notes.txt", b"not a valid document")
    assert exc_type.value.status_code == 415

    with pytest.raises(HTTPException) as exc_corrupt:
        validate_uploaded_file("broken.pdf", b"%PDF-1.4\ncorrupted-content")
    assert exc_corrupt.value.status_code == 400


def test_real_synthetic_pdf_amount_due_and_subtotal_discrepancy():
    pdf_path = Path("/Users/suryamkandapu/Downloads/InvoiceGuard_Synthetic_Validation_Invoice.pdf")
    if not pdf_path.is_file():
        pytest.skip("Real synthetic validation PDF not present at expected path")

    processed = process_document(pdf_path.read_bytes(), "application/pdf")
    assert processed.has_usable_text is True
    assert "AMOUNT DUE" in processed.raw_text
    assert "$1,928.34" in processed.raw_text

    payload = json.dumps({
      "vendor_name": {"value": "NORTHSTAR FACILITIES SUPPLY CO.", "source_text": "NORTHSTAR FACILITIES SUPPLY CO."},
      "invoice_number": {"value": "NS-2026-1207", "source_text": "Invoice number: NS-2026-1207"},
      "invoice_date": {"value": "2026-12-07", "source_text": "Invoice date: December 7, 2026"},
      "due_date": {"value": "2027-01-06", "source_text": "Due date: January 6, 2027"},
      "currency": {"value": "USD", "source_text": "$1,928.34"},
      "subtotal": {"value": 1785.50, "source_text": "Subtotal\n$1,785.50"},
      "discount_amount": {"value": 0.00, "source_text": "Discount\n$0.00"},
      "tax_amount": {"value": 142.84, "source_text": "Sales tax (8.00%)\n$142.84"},
      "total_amount": {"value": None, "source_text": None},
      "amount_due": {"value": 1928.34, "source_text": "AMOUNT DUE\n$1,928.34"},
      "line_items": [
        {"description": "Ergonomic visitor chairs, charcoal", "quantity": 4, "unit_price": 185.00, "line_total": 740.00, "source_text": "NS-CHAIR-14\nErgonomic visitor chairs, charcoal\n4\n$185.00\n$740.00"},
        {"description": "Adjustable workstation desks", "quantity": 2, "unit_price": 325.00, "line_total": 650.00, "source_text": "NS-DESK-08\nAdjustable workstation desks\n2\n$325.00\n$650.00"},
        {"description": "LED task lamps, 4000K", "quantity": 5, "unit_price": 42.00, "line_total": 210.00, "source_text": "NS-LAMP-03\nLED task lamps, 4000K\n5\n$42.00\n$210.00"},
        {"description": "Cable management kits", "quantity": 6, "unit_price": 31.50, "line_total": 189.00, "source_text": "NS-CABLE-22\nCable management kits\n6\n$31.50\n$189.00"}
      ]
    })

    with patch("app.services.llm_extractor.call_groq_json", return_value=payload):
        extracted, err = extract_invoice_data(processed.raw_text)

    assert err is None
    assert extracted is not None
    assert extracted.total_amount.value == Decimal("1928.34")
    assert extracted.total_amount.verified is True
    assert extracted.subtotal.value == Decimal("1785.50")
    assert extracted.tax_amount.value == Decimal("142.84")

    with patch("app.services.verification_engine.get_supabase_client", side_effect=_mock_supabase_no_dups):
        summary = run_invoice_verification(
            invoice_id="inv-real-pdf-1",
            file_hash="hash-real-pdf-1",
            invoice_data={
                "vendor_name": extracted.vendor_name.value,
                "invoice_number": extracted.invoice_number.value,
                "invoice_date": str(extracted.invoice_date.value),
                "due_date": str(extracted.due_date.value),
                "subtotal": float(extracted.subtotal.value),
                "discount_amount": float(extracted.discount_amount.value),
                "tax_amount": float(extracted.tax_amount.value),
                "total_amount": float(extracted.total_amount.value),
                "raw_text": processed.raw_text,
            },
            line_items=[
                {"description": "Ergonomic visitor chairs, charcoal", "quantity": 4, "unit_price": 185.0, "line_total": 740.0},
                {"description": "Adjustable workstation desks", "quantity": 2, "unit_price": 325.0, "line_total": 650.0},
                {"description": "LED task lamps, 4000K", "quantity": 5, "unit_price": 42.0, "line_total": 210.0},
                {"description": "Cable management kits", "quantity": 6, "unit_price": 31.5, "line_total": 189.0},
            ],
            unverified_fields=[],
        )

    by_name = {c.check_name: c for c in summary.checks}
    assert by_name["required_fields"].status == "pass"
    assert by_name["line_item_math"].status == "pass"
    assert by_name["subtotal_math"].status == "fail"
    assert by_name["subtotal_math"].details["difference"] == "3.50"
    assert by_name["grand_total_math"].status == "pass"
    assert summary.overall_status == "flagged"


def test_webp_image_ocr_and_vendor_header_extraction():
    from PIL import ImageFont

    img = Image.new("RGB", (2200, 1200), "white")
    draw = ImageDraw.Draw(img)
    font = None
    for font_path in (
        "/System/Library/Fonts/Supplemental/Arial.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        if Path(font_path).is_file():
            try:
                font = ImageFont.truetype(font_path, size=36)
                break
            except Exception:
                pass
    if font is None:
        font = ImageFont.load_default()

    lines = [
        "TERRAFORM OFFICE SUPPLIES",
        "GSTIN: 36AABCT4821Q1Z5 | 24 Lake View Road, Hyderabad, Telangana 500081, India",
        "TAX INVOICE",
        "Invoice Number: TOS-2026-1208",
        "Invoice Date: 08 January 2027",
        "Due Date: 07 February 2027",
        "Purchase Order: PO-CC-2026-118",
        "Currency: INR",
        "AMOUNT DUE: 19,470.00",
    ]
    y = 60
    for line in lines:
        draw.text((80, y), line, fill="black", font=font)
        y += 85

    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=95)
    processed = process_document(buf.getvalue(), "image/webp")

    assert processed.extraction_method == "ocr"
    assert processed.has_usable_text is True
    assert len(processed.raw_text.strip()) > 20

    raw_for_llm = "\n".join(lines)
    payload = json.dumps({
        "vendor_name": {"value": "TERRAFORM OFFICE SUPPLIES", "source_text": "TERRAFORM OFFICE SUPPLIES"},
        "vendor_address": {"value": "24 Lake View Road, Hyderabad, Telangana 500081, India", "source_text": "24 Lake View Road, Hyderabad, Telangana 500081, India"},
        "tax_id": {"value": "36AABCT4821Q1Z5", "source_text": "36AABCT4821Q1Z5"},
        "invoice_number": {"value": "TOS-2026-1208", "source_text": "Invoice Number: TOS-2026-1208"},
        "invoice_date": {"value": "2027-01-08", "source_text": "Invoice Date: 08 January 2027"},
        "due_date": {"value": "2027-02-07", "source_text": "Due Date: 07 February 2027"},
        "purchase_order_number": {"value": "PO-CC-2026-118", "source_text": "Purchase Order: PO-CC-2026-118"},
        "currency": {"value": "INR", "source_text": "Currency: INR"},
        "subtotal": {"value": None, "source_text": None},
        "tax_amount": {"value": None, "source_text": None},
        "discount_amount": {"value": None, "source_text": None},
        "total_amount": {"value": None, "source_text": None},
        "amount_due": {"value": 19470.00, "source_text": "AMOUNT DUE: 19,470.00"},
        "line_items": [],
    })

    with patch("app.services.llm_extractor.call_groq_json", return_value=payload):
        extracted, err = extract_invoice_data(raw_for_llm)

    assert err is None
    assert extracted is not None
    assert extracted.vendor_name.value == "TERRAFORM OFFICE SUPPLIES"
    assert extracted.vendor_name.verified is True
    assert extracted.invoice_number.value == "TOS-2026-1208"
    assert extracted.invoice_number.verified is True
    assert extracted.total_amount.value == Decimal("19470.00")
    assert extracted.total_amount.verified is True
