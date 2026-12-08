import io
from unittest.mock import patch
from PIL import Image, ImageDraw, ImageFilter
import pytesseract
from app.services.llm_extractor import extract_invoice_data
from app.services.ocr_service import extract_text_from_image_bytes, preprocess_image_for_ocr


def _render_invoice_image_bytes(
    blur: bool = False,
    low_res: bool = False,
    dark_tilt: bool = False,
) -> bytes:
    w, h = (520, 360) if low_res else (1200, 800)
    bg = (55, 55, 58) if dark_tilt else (255, 255, 255)
    fg = (185, 185, 190) if dark_tilt else (0, 0, 0)
    img = Image.new("RGB", (w, h), bg)
    draw = ImageDraw.Draw(img)
    pad_x = 24 if low_res else 50
    step_y = 32 if low_res else 70
    lines = [
        "VIJAYA AUTO COMPONENTS PVT LTD",
        "TAX INVOICE",
        "Invoice No: VAC/26-27/0348  Invoice Date: 04/12/2026  Due Date: 03/01/2027",
        "Bill To: Sri Balaji Motors Service Centre",
        "Brake Pad Set (Front)   24   965.50   20772.00",
        "AMOUNT DUE   70688.79",
    ]
    for i, line in enumerate(lines):
        draw.text((pad_x, pad_x + i * step_y), line, fill=fg)
    if blur:
        img = img.filter(ImageFilter.GaussianBlur(radius=1.2))
    if dark_tilt:
        img = img.rotate(-4.0, resample=Image.Resampling.BICUBIC, expand=True, fillcolor=(30, 30, 32))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_vijaya_auto_header_vs_bill_to_customer_and_noisy_fields():
    noisy_ocr_text = (
        "TAX INVOICE\n"
        "VIJAYA AUTO COMPONENTS PVT LTD\n"
        "GSTIN: 36AABCV1234F1Z5\n"
        "Invoice No: VAC-2026-089A   Invoice Date: 05/12/2026   Due Date: 20/12/2026\n"
        "Bill To:\n"
        "Sri Balaji Motors Service Centre\n"
        "Brake Pads   2   1500.00   3000.00\n"
        "Total   3000.00"
    )

    llm_payload = """{
      "vendor_name": {"value": "Sr Bata Motors Service Contre", "source_text": "Sri Balaji Motors Service Centre"},
      "vendor_address": {"value": null, "source_text": null},
      "tax_id": {"value": "36AABCV1234F1Z5", "source_text": "GSTIN: 36AABCV1234F1Z5"},
      "invoice_number": {"value": null, "source_text": null},
      "invoice_date": {"value": null, "source_text": null},
      "due_date": {"value": null, "source_text": null},
      "purchase_order_number": {"value": null, "source_text": null},
      "currency": {"value": "INR", "source_text": "Total 3000.00"},
      "subtotal": {"value": 3000.00, "source_text": "Total   3000.00"},
      "tax_amount": {"value": null, "source_text": null},
      "discount_amount": {"value": null, "source_text": null},
      "total_amount": {"value": 3000.00, "source_text": "Total   3000.00"},
      "amount_due": {"value": null, "source_text": null},
      "line_items": []
    }"""

    with patch("app.services.llm_extractor.call_groq_json", return_value=llm_payload):
        extracted, err = extract_invoice_data(noisy_ocr_text)

    assert err is None
    assert extracted is not None
    assert extracted.vendor_name.value == "VIJAYA AUTO COMPONENTS PVT LTD"
    assert extracted.vendor_name.verified is True
    assert "Balaji" not in extracted.vendor_name.value
    assert "Bata" not in extracted.vendor_name.value
    assert extracted.invoice_number.value == "VAC-2026-089A"
    assert extracted.invoice_number.verified is True
    assert str(extracted.invoice_date.value) == "2026-12-05"
    assert extracted.invoice_date.verified is True
    assert str(extracted.due_date.value) == "2026-12-20"
    assert extracted.due_date.verified is True


def test_unreadable_blurry_fields_stay_unverified_without_guessing():
    blurry_text = (
        "TAX INVOICE\n"
        "%%% ### @@@\n"
        "Bill To:\n"
        "Sri Balaji Motors Service Centre\n"
        "Invoice No: ???   Date: ##/##/####"
    )
    llm_payload = """{
      "vendor_name": {"value": null, "source_text": null},
      "vendor_address": {"value": null, "source_text": null},
      "tax_id": {"value": null, "source_text": null},
      "invoice_number": {"value": null, "source_text": null},
      "invoice_date": {"value": null, "source_text": null},
      "due_date": {"value": null, "source_text": null},
      "purchase_order_number": {"value": null, "source_text": null},
      "currency": {"value": null, "source_text": null},
      "subtotal": {"value": null, "source_text": null},
      "tax_amount": {"value": null, "source_text": null},
      "discount_amount": {"value": null, "source_text": null},
      "total_amount": {"value": null, "source_text": null},
      "amount_due": {"value": null, "source_text": null},
      "line_items": []
    }"""

    with patch("app.services.llm_extractor.call_groq_json", return_value=llm_payload):
        extracted, err = extract_invoice_data(blurry_text)

    assert err is None
    assert extracted is not None
    assert extracted.vendor_name.value is None
    assert extracted.vendor_name.verified is False
    assert extracted.invoice_number.value is None
    assert extracted.invoice_number.verified is False
    assert extracted.invoice_date.value is None
    assert extracted.invoice_date.verified is False


def test_clean_vs_degraded_ocr_comparison_and_original_preserved():
    clean_bytes = _render_invoice_image_bytes(blur=False, low_res=False, dark_tilt=False)
    degraded_bytes = _render_invoice_image_bytes(blur=True, low_res=True, dark_tilt=True)

    with Image.open(io.BytesIO(degraded_bytes)) as orig:
        orig_size = orig.size
        orig_mode = orig.mode
        processed = preprocess_image_for_ocr(orig)
        assert orig.size == orig_size
        assert orig.mode == orig_mode
        assert processed.size[0] >= orig_size[0]

    raw_degraded_ocr = pytesseract.image_to_string(
        Image.open(io.BytesIO(degraded_bytes)), config="--oem 3 --psm 6"
    ).strip()
    processed_degraded_ocr = extract_text_from_image_bytes(degraded_bytes)
    clean_ocr = extract_text_from_image_bytes(clean_bytes)

    assert len(clean_ocr) > 0
    assert isinstance(raw_degraded_ocr, str)
    assert isinstance(processed_degraded_ocr, str)
    print(
        f"\nOCR char counts -> clean: {len(clean_ocr)} | "
        f"raw_degraded: {len(raw_degraded_ocr)} | processed_degraded: {len(processed_degraded_ocr)}"
    )


def test_not_an_invoice_rejected_before_storage():
    from types import SimpleNamespace
    from fastapi import HTTPException
    from app.services.invoice_service import process_and_store_invoice

    fake_processed = SimpleNamespace(
        raw_text="Sunny morning view of a house and garden path.",
        has_usable_text=True,
        page_count=1,
    )
    fake_extracted = SimpleNamespace(
        vendor_name=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        vendor_address=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        tax_id=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        invoice_number=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        purchase_order_number=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        invoice_date=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        due_date=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        currency=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        subtotal=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        tax_amount=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        discount_amount=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        total_amount=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        amount_due=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        line_items=[],
    )

    with (
        patch("app.services.invoice_service.get_supabase_client", return_value=object()),
        patch("app.services.invoice_service.find_exact_duplicate_invoice", return_value=None),
        patch("app.services.invoice_service.process_document", return_value=fake_processed),
        patch("app.services.invoice_service.extract_invoice_data", return_value=(fake_extracted, None)),
    ):
        try:
            process_and_store_invoice("photo.png", _render_invoice_image_bytes())
            assert False, "Expected HTTPException for non-invoice upload"
        except HTTPException as exc:
            assert exc.status_code == 422
            assert isinstance(exc.detail, dict)
            assert exc.detail["code"] == "NOT_AN_INVOICE"
            assert "proper invoice" in exc.detail["message"].lower()


def test_low_clarity_invoice_under_five_matches_rejected_before_storage():
    from types import SimpleNamespace
    from fastapi import HTTPException
    from app.services.invoice_service import process_and_store_invoice

    fake_processed = SimpleNamespace(
        raw_text="TAX INVOICE blurry partial header only",
        has_usable_text=True,
        page_count=1,
    )
    fake_extracted = SimpleNamespace(
        vendor_name=SimpleNamespace(
            value="VIJAYA AUTO COMPONENTS PVT LTD",
            source_text="VIJAYA AUTO COMPONENTS PVT LTD",
            verified=True,
            warning=None,
        ),
        vendor_address=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        tax_id=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        invoice_number=SimpleNamespace(
            value="VAC-01",
            source_text="VAC-01",
            verified=True,
            warning=None,
        ),
        purchase_order_number=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        invoice_date=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        due_date=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        currency=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        subtotal=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        tax_amount=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        discount_amount=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        total_amount=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        amount_due=SimpleNamespace(value=None, source_text=None, verified=False, warning=None),
        line_items=[],
    )

    with (
        patch("app.services.invoice_service.get_supabase_client", return_value=object()),
        patch("app.services.invoice_service.find_exact_duplicate_invoice", return_value=None),
        patch("app.services.invoice_service.process_document", return_value=fake_processed),
        patch("app.services.invoice_service.extract_invoice_data", return_value=(fake_extracted, None)),
    ):
        try:
            process_and_store_invoice("blurry_vijaya.png", _render_invoice_image_bytes(blur=True))
            assert False, "Expected HTTPException for low-clarity <5 match upload"
        except HTTPException as exc:
            assert exc.status_code == 422
            assert isinstance(exc.detail, dict)
            assert exc.detail["code"] == "LOW_CLARITY_INVOICE"
            assert "clearer invoice" in exc.detail["message"].lower()
