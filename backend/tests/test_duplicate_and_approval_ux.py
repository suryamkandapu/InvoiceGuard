from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
import pytest
from fastapi import HTTPException

from app.schemas.invoice import HumanReviewRequest
from app.services.invoice_service import apply_human_review, process_and_store_invoice
from app.utils.file_validator import ValidatedFile


def _make_fake_supabase(existing_rows=None):
    """In-memory mock of Supabase tables & storage so we can assert zero extra writes."""
    existing_rows = list(existing_rows or [])
    inserted_invoices = []
    inserted_line_items = []
    inserted_verifications = []
    inserted_audits = []
    storage_uploads = []
    storage_removals = []

    class QueryBuilder:
        def __init__(self, table_name):
            self.table_name = table_name
            self._op = "select"
            self._filters = []
            self._payload = None

        def select(self, *_args, **_kwargs):
            self._op = "select"
            return self

        def insert(self, payload):
            self._op = "insert"
            self._payload = payload
            return self

        def update(self, payload):
            self._op = "update"
            self._payload = payload
            return self

        def delete(self):
            self._op = "delete"
            return self

        def eq(self, col, val):
            self._filters.append(("eq", col, val))
            return self

        def neq(self, col, val):
            self._filters.append(("neq", col, val))
            return self

        def ilike(self, col, val):
            self._filters.append(("ilike", col, val))
            return self

        def in_(self, col, vals):
            self._filters.append(("in", col, vals))
            return self

        def order(self, *_args, **_kwargs):
            return self

        def limit(self, *_args, **_kwargs):
            return self

        def _match_rows(self, rows):
            out = list(rows)
            for op, col, val in self._filters:
                if op == "eq":
                    out = [r for r in out if r.get(col) == val]
                elif op == "neq":
                    out = [r for r in out if r.get(col) != val]
                elif op == "ilike":
                    out = [
                        r for r in out
                        if (r.get(col) or "").lower() == (val or "").lower()
                    ]
            return out

        def execute(self):
            if self.table_name == "invoices":
                if self._op == "select":
                    return MagicMock(data=self._match_rows(existing_rows))
                if self._op == "insert":
                    row = dict(self._payload)
                    row.setdefault("created_at", "2026-12-06T12:00:00Z")
                    row.setdefault("updated_at", row["created_at"])
                    existing_rows.append(row)
                    inserted_invoices.append(row)
                    return MagicMock(data=[row])
                if self._op == "update":
                    matched = self._match_rows(existing_rows)
                    for r in matched:
                        r.update(self._payload)
                    return MagicMock(data=matched)

            if self.table_name == "invoice_line_items":
                if self._op == "select":
                    return MagicMock(data=self._match_rows(inserted_line_items))
                if self._op == "insert":
                    rows = self._payload if isinstance(self._payload, list) else [self._payload]
                    inserted_line_items.extend(rows)
                    return MagicMock(data=rows)
                if self._op == "delete":
                    return MagicMock(data=[])

            if self.table_name == "verification_results":
                if self._op == "select":
                    return MagicMock(data=self._match_rows(inserted_verifications))
                if self._op == "insert":
                    rows = self._payload if isinstance(self._payload, list) else [self._payload]
                    inserted_verifications.extend(rows)
                    return MagicMock(data=rows)
                if self._op == "delete":
                    return MagicMock(data=[])

            if self.table_name == "review_actions":
                if self._op == "insert":
                    rows = self._payload if isinstance(self._payload, list) else [self._payload]
                    for idx, r in enumerate(rows, start=1):
                        r.setdefault("id", f"audit-{len(inserted_audits) + idx}")
                    inserted_audits.extend(rows)
                    return MagicMock(data=rows)
                if self._op == "delete":
                    return MagicMock(data=[])

            return MagicMock(data=[])

    sb = MagicMock()
    sb.table.side_effect = lambda name: QueryBuilder(name)

    bucket = MagicMock()
    bucket.upload.side_effect = lambda path, *_a, **_kw: storage_uploads.append(path)
    bucket.remove.side_effect = lambda paths: storage_removals.extend(paths)
    sb.storage.from_.return_value = bucket

    return sb, {
        "existing_rows": existing_rows,
        "inserted_invoices": inserted_invoices,
        "inserted_line_items": inserted_line_items,
        "inserted_verifications": inserted_verifications,
        "inserted_audits": inserted_audits,
        "storage_uploads": storage_uploads,
        "storage_removals": storage_removals,
    }


def _sf(value, source_text=None, verified=True, warning=None):
    return SimpleNamespace(
        value=value,
        source_text=source_text if source_text is not None else (str(value) if value is not None else None),
        verified=verified,
        warning=warning,
    )


def _mock_extract_success(
    vendor="BLUEPEAK TECHNOLOGY & OFFICE SYSTEMS",
    inv_num="BP-2026-04782",
    total=2257.50,
    inv_date="2026-12-06",
):
    extracted = SimpleNamespace(
        vendor_name=_sf(vendor),
        vendor_address=_sf(None, verified=False),
        tax_id=_sf(None, verified=False),
        invoice_number=_sf(inv_num),
        purchase_order_number=_sf(None, verified=False),
        invoice_date=_sf(inv_date),
        due_date=_sf("2027-01-05"),
        currency=_sf("USD"),
        subtotal=_sf(Decimal(str(total))),
        tax_amount=_sf(Decimal("0.00")),
        discount_amount=_sf(Decimal("0.00")),
        total_amount=_sf(Decimal(str(total))),
        amount_due=_sf(Decimal(str(total))),
        line_items=[
            SimpleNamespace(
                description="Consulting Services",
                quantity=Decimal("1"),
                unit_price=Decimal(str(total)),
                tax_rate=Decimal("0"),
                line_total=Decimal(str(total)),
                source_text="Consulting Services",
                verified=True,
            )
        ],
    )
    return extracted, None


def test_duplicate_1_to_5_exact_hash_and_vendor_invoice_blocked_without_storage_or_db_writes():
    sb, state = _make_fake_supabase()

    fake_val_1 = ValidatedFile(
        file_name="bluepeak.pdf",
        mime_type="application/pdf",
        file_bytes=b"%PDF-1.4 bluepeak-v1",
        file_hash="sha256-aaa111",
        size_bytes=20,
    )
    fake_proc = MagicMock(
        has_usable_text=True,
        raw_text="BLUEPEAK TECHNOLOGY & OFFICE SYSTEMS BP-2026-04782 2026-12-06 USD 2257.50",
        page_count=1,
        extraction_method="pymupdf",
    )

    with (
        patch("app.services.invoice_service.get_supabase_client", return_value=sb),
        patch("app.services.verification_engine.get_supabase_client", return_value=sb),
        patch("app.services.invoice_service.validate_uploaded_file", return_value=fake_val_1),
        patch("app.services.invoice_service.process_document", return_value=fake_proc),
        patch("app.services.invoice_service.extract_invoice_data", return_value=_mock_extract_success()),
        patch(
            "app.services.invoice_service.upload_invoice_file",
            side_effect=lambda **kw: state["storage_uploads"].append(kw["file_name"]) or f"path/{kw['file_name']}",
        ),
        patch("app.services.invoice_service.create_signed_invoice_url", return_value="https://signed.example/doc.pdf"),
    ):
        # 1. First upload succeeds
        created = process_and_store_invoice("bluepeak.pdf", b"%PDF-1.4 bluepeak-v1")
        assert created.vendor_name == "BLUEPEAK TECHNOLOGY & OFFICE SYSTEMS"
        assert len(state["inserted_invoices"]) == 1
        assert len(state["storage_uploads"]) == 1

        # 2. Exact same PDF uploaded again -> HTTP 409 with structured existing_invoice, zero new writes
        with pytest.raises(HTTPException) as exc_hash:
            process_and_store_invoice("bluepeak.pdf", b"%PDF-1.4 bluepeak-v1")
        assert exc_hash.value.status_code == 409
        assert exc_hash.value.detail["code"] == "DUPLICATE_INVOICE"
        assert exc_hash.value.detail["existing_invoice"]["id"] == created.id
        assert len(state["inserted_invoices"]) == 1
        assert len(state["storage_uploads"]) == 1

        # 3 & 4. Different PDF bytes (different hash) with SAME vendor & invoice number -> HTTP 409, zero storage/DB writes
        fake_val_2 = ValidatedFile(
            file_name="bluepeak_rescanned.pdf",
            mime_type="application/pdf",
            file_bytes=b"%PDF-1.4 bluepeak-v2-different-bytes",
            file_hash="sha256-bbb222",
            size_bytes=36,
        )
        with patch("app.services.invoice_service.validate_uploaded_file", return_value=fake_val_2):
            with pytest.raises(HTTPException) as exc_vendor:
                process_and_store_invoice("bluepeak_rescanned.pdf", b"%PDF-1.4 bluepeak-v2-different-bytes")
        assert exc_vendor.value.status_code == 409
        assert exc_vendor.value.detail["code"] == "DUPLICATE_INVOICE"
        assert exc_vendor.value.detail["existing_invoice"]["invoice_number"] == "BP-2026-04782"
        assert len(state["inserted_invoices"]) == 1
        assert len(state["storage_uploads"]) == 1


def test_duplicate_6_similar_invoice_with_different_invoice_number_allowed_with_warning():
    sb, state = _make_fake_supabase(
        existing_rows=[
            {
                "id": "orig-1",
                "file_name": "bp-1.pdf",
                "file_hash": "sha256-111",
                "vendor_name": "BLUEPEAK TECHNOLOGY & OFFICE SYSTEMS",
                "normalized_vendor_name": "bluepeaktechnologyofficesystems",
                "invoice_number": "BP-2026-04782",
                "normalized_invoice_number": "bp202604782",
                "invoice_date": "2026-12-06",
                "currency": "USD",
                "total_amount": 2257.50,
                "status": "Approved",
            }
        ]
    )

    fake_val_similar = ValidatedFile(
        file_name="bp-2.pdf",
        mime_type="application/pdf",
        file_bytes=b"%PDF-1.4 second-invoice",
        file_hash="sha256-999",
        size_bytes=24,
    )
    fake_proc = MagicMock(
        has_usable_text=True,
        raw_text="BLUEPEAK TECHNOLOGY & OFFICE SYSTEMS BP-2026-04783 2026-12-06 USD 2257.50",
        page_count=1,
        extraction_method="pymupdf",
    )

    with (
        patch("app.services.invoice_service.get_supabase_client", return_value=sb),
        patch("app.services.verification_engine.get_supabase_client", return_value=sb),
        patch("app.services.invoice_service.validate_uploaded_file", return_value=fake_val_similar),
        patch("app.services.invoice_service.process_document", return_value=fake_proc),
        patch(
            "app.services.invoice_service.extract_invoice_data",
            return_value=_mock_extract_success(inv_num="BP-2026-04783", total=2257.50),
        ),
        patch("app.services.invoice_service.upload_invoice_file", return_value="path/bp-2.pdf"),
        patch("app.services.invoice_service.create_signed_invoice_url", return_value="https://signed.example/bp-2.pdf"),
    ):
        created = process_and_store_invoice("bp-2.pdf", b"%PDF-1.4 second-invoice")
        assert created.invoice_number == "BP-2026-04783"
        assert created.status == "Ready for Review"
        fuzzy_logs = [l for l in created.verification_logs if l["check_name"] == "fuzzy_duplicate_check"]
        assert len(fuzzy_logs) == 1
        assert fuzzy_logs[0]["severity"] == "warning"


def test_approval_1_to_8_structured_block_then_fix_and_approve_and_override():
    sb, state = _make_fake_supabase(
        existing_rows=[
            {
                "id": "inv-err-1",
                "file_name": "bad_math.pdf",
                "file_hash": "sha256-bad",
                "status": "Needs Attention",
                "vendor_name": "Northstar Supply",
                "normalized_vendor_name": "northstarsupply",
                "invoice_number": "NS-9001",
                "normalized_invoice_number": "ns9001",
                "invoice_date": "2026-12-06",
                "due_date": "2027-01-05",
                "currency": "USD",
                "subtotal": 2176.00,
                "tax_amount": 157.50,
                "total_amount": 2257.50,
                "raw_text": "Northstar Supply NS-9001",
                "extracted_fields": {},
                "created_at": "2026-12-06T10:00:00Z",
                "updated_at": "2026-12-06T10:00:00Z",
            }
        ]
    )

    with (
        patch("app.services.invoice_service.get_supabase_client", return_value=sb),
        patch("app.services.verification_engine.get_supabase_client", return_value=sb),
        patch("app.services.invoice_service.create_signed_invoice_url", return_value=None),
    ):
        # 2, 3, 4, 5: Attempt Approve while critical math check fails -> HTTP 409 structured payload, stays unapproved
        with pytest.raises(HTTPException) as exc_block:
            apply_human_review("inv-err-1", HumanReviewRequest(status="approved"))
        assert exc_block.value.status_code == 409
        assert exc_block.value.detail["code"] == "APPROVAL_BLOCKED"
        assert exc_block.value.detail["title"] == "Approval Blocked"
        failing = exc_block.value.detail["failing_checks"]
        assert any(c["check_name"] == "grand_total_math" for c in failing)
        assert state["existing_rows"][0]["status"] == "Needs Attention"

        # 8: Test explicit policy override with mandatory justification -> succeeds and logs to review_actions
        overridden = apply_human_review(
            "inv-err-1",
            HumanReviewRequest(
                status="approved",
                override_critical=True,
                override_reason="Approved per CFO variance memo #44",
            ),
        )
        assert overridden.status == "Approved"
        assert any(a["action_type"] == "critical_override" for a in state["inserted_audits"])

        # Reset status and test 6 & 7: Correct the discount ($76), Save & Re-Verify, then Approve normally
        state["existing_rows"][0]["status"] = "Needs Attention"
        reverified = apply_human_review(
            "inv-err-1",
            HumanReviewRequest(discount_amount=76.00),
        )
        assert reverified.status == "Ready for Review"

        approved = apply_human_review(
            "inv-err-1",
            HumanReviewRequest(status="approved"),
        )
        assert approved.status == "Approved"
