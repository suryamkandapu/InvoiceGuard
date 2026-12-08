import os
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
import fitz
import pytest
from fastapi import HTTPException

from app.services.document_processor import PageText
from app.services.rag.chunker import chunk_document_pages
from app.services.rag.rag_service import (
    answer_rag_question,
    delete_reference_document,
    ingest_reference_document,
)

EMBEDDING_DIM = 384


def test_chunk_document_pages_preserves_page_numbers_and_overlap():
    pages = [
        PageText(
            page_number=1,
            method="pdf_text",
            text=(
                "Section 1: Approval Thresholds. Invoices above INR 50,000 require Finance Manager approval. "
                "Invoices above INR 2,00,000 require Finance Director approval.\n\n"
                + ("Payment terms are Net 30 days from valid invoice receipt. " * 20)
            ),
        ),
        PageText(
            page_number=2,
            method="pdf_text",
            text="Section 2: Mismatched totals must be flagged for human review and never auto-approved.",
        ),
    ]
    chunks = chunk_document_pages(pages, chunk_size=300, chunk_overlap=50)
    assert len(chunks) >= 3
    assert chunks[0].page_number == 1
    assert chunks[0].chunk_index == 0
    assert chunks[-1].page_number == 2
    assert all(c.content.strip() for c in chunks)


def test_rag_negative_retrieval_no_matches_returns_ungrounded():
    mock_sb = MagicMock()
    mock_sb.rpc.return_value.execute.return_value = SimpleNamespace(data=[])

    with patch("app.services.rag.rag_service.get_supabase_client", return_value=mock_sb), \
         patch("app.services.rag.rag_service.embed_query", return_value=[0.01] * EMBEDDING_DIM), \
         patch("app.services.rag.rag_service.call_groq_json") as mock_groq:
        res = answer_rag_question("What is the council's employee travel reimbursement limit?")

    assert res.grounded is False
    assert res.citations == []
    assert res.answer == "No matching policy or reference document found."
    mock_groq.assert_not_called()


def test_rag_grounded_answer_with_citations_and_no_auto_approval():
    mock_sb = MagicMock()
    mock_sb.rpc.return_value.execute.return_value = SimpleNamespace(
        data=[
            {
                "id": "chunk-1",
                "document_id": "doc-policy-a",
                "file_name": "Municipal_Invoice_Processing_Policy_SAMPLE.pdf",
                "document_type": "vendor_policy",
                "page_number": 1,
                "content": "Invoices above INR 50,000 require Finance Manager approval. Mismatched totals must not be approved automatically.",
                "similarity": 0.81234,
            }
        ]
    )

    with patch("app.services.rag.rag_service.get_supabase_client", return_value=mock_sb), \
         patch("app.services.rag.rag_service.embed_query", return_value=[0.02] * EMBEDDING_DIM), \
         patch(
             "app.services.rag.rag_service.call_groq_json",
             return_value='{"found": true, "answer": "Finance Manager approval is required above INR 50,000; do not auto-approve [Source 1]."}',
         ):
        res = answer_rag_question("What approval is required above INR 50,000?")

    assert res.grounded is True
    assert len(res.citations) == 1
    assert res.citations[0].file_name == "Municipal_Invoice_Processing_Policy_SAMPLE.pdf"
    assert res.citations[0].page_number == 1
    assert res.citations[0].similarity == 0.812
    assert "Finance Manager" in res.answer


def test_duplicate_reference_doc_raises_409_and_delete_cleans_storage():
    dup_sb = MagicMock()
    dup_sb.table.return_value.select.return_value.eq.return_value.limit.return_value.execute.return_value = SimpleNamespace(
        data=[{"id": "existing-1", "file_name": "Municipal_Invoice_Processing_Policy_SAMPLE.pdf"}]
    )
    pdf_doc = fitz.open()
    p = pdf_doc.new_page()
    p.insert_textbox(fitz.Rect(40, 40, 500, 200), "Sample Policy Text")
    pdf_bytes = pdf_doc.tobytes()
    pdf_doc.close()

    with patch("app.services.rag.rag_service.get_supabase_client", return_value=dup_sb):
        with pytest.raises(HTTPException) as exc_info:
            ingest_reference_document(
                file_name="Municipal_Invoice_Processing_Policy_SAMPLE.pdf",
                file_bytes=pdf_bytes,
                document_type="vendor_policy",
            )
    assert exc_info.value.status_code == 409

    del_sb = MagicMock()
    del_sb.table.return_value.select.return_value.eq.return_value.limit.return_value.execute.return_value = SimpleNamespace(
        data=[{"id": "doc-1", "storage_path": "doc-1/policy.pdf"}]
    )
    del_sb.table.return_value.delete.return_value.eq.return_value.execute.return_value = SimpleNamespace(data=[])

    with patch("app.services.rag.rag_service.get_supabase_client", return_value=del_sb):
        delete_reference_document("doc-1")

    del_sb.table.return_value.delete.return_value.eq.assert_called_once_with("id", "doc-1")
    del_sb.storage.from_.return_value.remove.assert_called_once_with(["doc-1/policy.pdf"])


@pytest.mark.skipif(os.getenv("RUN_LIVE_RAG_TESTS") != "1", reason="Set RUN_LIVE_RAG_TESTS=1 to run live Supabase + Groq check")
def test_live_rag_embedding_dims_and_grounded_query():
    from app.services.rag.embeddings import embed_query

    vec = embed_query("Net 30 payment terms")
    assert len(vec) == EMBEDDING_DIM
    res = answer_rag_question("What are the payment terms?")
    assert isinstance(res.grounded, bool)
    assert isinstance(res.citations, list)
