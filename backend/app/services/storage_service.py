import re
from typing import Optional
from fastapi import HTTPException
from app.config import get_settings
from app.database.supabase_client import get_supabase_client


def _sanitize_filename(file_name: str) -> str:
    """Keep filenames URL- and storage-safe while preserving extension."""
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "_", file_name.strip())
    return cleaned or "document.bin"


def upload_invoice_file(
    invoice_id: str,
    file_name: str,
    file_bytes: bytes,
    mime_type: str,
) -> str:
    settings = get_settings()
    sb = get_supabase_client()
    safe_name = _sanitize_filename(file_name)
    storage_path = f"{invoice_id}/{safe_name}"

    try:
        sb.storage.from_(settings.SUPABASE_INVOICES_BUCKET).upload(
            path=storage_path,
            file=file_bytes,
            file_options={"content-type": mime_type, "upsert": "true"},
        )
        return storage_path
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to upload invoice to Supabase Storage: {exc}",
        ) from exc


def create_signed_invoice_url(storage_path: str, expires_in: int = 3600) -> Optional[str]:
    settings = get_settings()
    sb = get_supabase_client()
    try:
        res = sb.storage.from_(settings.SUPABASE_INVOICES_BUCKET).create_signed_url(
            storage_path, expires_in
        )
        if isinstance(res, dict):
            return res.get("signedURL") or res.get("signedUrl")
        return None
    except Exception:
        return None


def download_invoice_file(storage_path: str) -> bytes:
    settings = get_settings()
    sb = get_supabase_client()
    try:
        return sb.storage.from_(settings.SUPABASE_INVOICES_BUCKET).download(storage_path)
    except Exception as exc:
        raise HTTPException(
            status_code=404,
            detail=f"Invoice file not found in storage: {exc}",
        ) from exc


def upload_reference_file(
    document_id: str,
    file_name: str,
    file_bytes: bytes,
    mime_type: str,
) -> str:
    settings = get_settings()
    sb = get_supabase_client()
    safe_name = _sanitize_filename(file_name)
    storage_path = f"{document_id}/{safe_name}"

    try:
        sb.storage.from_(settings.SUPABASE_REFERENCE_BUCKET).upload(
            path=storage_path,
            file=file_bytes,
            file_options={"content-type": mime_type, "upsert": "true"},
        )
        return storage_path
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to upload reference document to Supabase Storage: {exc}",
        ) from exc


def download_reference_file(storage_path: str) -> bytes:
    settings = get_settings()
    sb = get_supabase_client()
    try:
        return sb.storage.from_(settings.SUPABASE_REFERENCE_BUCKET).download(storage_path)
    except Exception as exc:
        raise HTTPException(
            status_code=404,
            detail=f"Reference document not found in storage: {exc}",
        ) from exc