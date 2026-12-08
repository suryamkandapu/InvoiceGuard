import mimetypes
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from app.schemas.rag import RagQueryRequest, RagQueryResponse, ReferenceDocType
from app.services.rag.rag_service import (
    answer_rag_question,
    get_reference_document_file,
    delete_reference_document,
    ingest_reference_document,
    list_reference_documents,
)

router = APIRouter(prefix="/rag", tags=["RAG Knowledge Base"])


@router.post("/documents")
async def upload_reference_document(
    file: UploadFile = File(...),
    document_type: ReferenceDocType = Form(default="vendor_policy"),
    vendor_name: Optional[str] = Form(default=None),
) -> Dict[str, Any]:
    """Ingest, chunk, embed, and index a reference policy, contract, or PO document."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="Uploaded file must have a filename.")
    file_bytes = await file.read()
    return ingest_reference_document(
        file_name=file.filename,
        file_bytes=file_bytes,
        document_type=document_type,
        vendor_name=vendor_name,
    )


@router.get("/documents", response_model=List[Dict[str, Any]])
def get_reference_documents() -> List[Dict[str, Any]]:
    """List all indexed reference documents in the knowledge base."""
    return list_reference_documents()


@router.delete("/documents/{document_id}")
def remove_reference_document(document_id: str) -> Dict[str, str]:
    """Delete a reference document, its vector chunks, and its stored file."""
    delete_reference_document(document_id)
    return {"status": "deleted", "id": document_id}


@router.post("/query", response_model=RagQueryResponse)
def query_knowledge_base(payload: RagQueryRequest) -> RagQueryResponse:
    """Answer a policy, contract, or invoice compliance question with grounded citations."""
    return answer_rag_question(
        question=payload.question,
        invoice_id=payload.invoice_id,
    )

@router.get("/documents/{document_id}/file")
def view_reference_document_file(document_id: str) -> Response:
    """Stream the stored reference document inline for viewing/download."""
    file_bytes, file_name = get_reference_document_file(document_id)
    media_type, _ = mimetypes.guess_type(file_name)
    if file_name.lower().endswith(".pdf") or not media_type:
        media_type = "application/pdf"
    safe_name = file_name.replace('"', "")
    return Response(
        content=file_bytes,
        media_type=media_type,
        headers={"Content-Disposition": f'inline; filename="{safe_name}"'},
    )
