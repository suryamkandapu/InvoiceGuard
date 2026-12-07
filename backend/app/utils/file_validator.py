import hashlib
import io
from dataclasses import dataclass
import fitz  # PyMuPDF
from PIL import Image, UnidentifiedImageError
from fastapi import HTTPException
from app.config import get_settings

ALLOWED_MIME_TYPES = {
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/webp",
}


@dataclass
class ValidatedFile:
    file_name: str
    mime_type: str
    file_bytes: bytes
    file_hash: str
    size_bytes: int


def detect_mime_from_signature(data: bytes) -> str | None:
    """Inspect magic bytes to determine real file type regardless of filename extension."""
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if len(data) >= 12 and data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def validate_uploaded_file(file_name: str, file_bytes: bytes) -> ValidatedFile:
    settings = get_settings()
    size_bytes = len(file_bytes)

    if size_bytes == 0:
        raise HTTPException(
            status_code=400,
            detail=f"File '{file_name}' is empty (0 bytes).",
        )

    if size_bytes > settings.max_upload_size_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File '{file_name}' exceeds maximum size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
        )

    detected_mime = detect_mime_from_signature(file_bytes)
    if detected_mime not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported file format for '{file_name}'. Allowed types: PDF, PNG, JPG, JPEG, WEBP.",
        )

    # Verify structural integrity so malformed files fail cleanly at upload time
    if detected_mime == "application/pdf":
        try:
            doc = fitz.open(stream=file_bytes, filetype="pdf")
            if doc.page_count < 1:
                raise HTTPException(
                    status_code=400,
                    detail=f"PDF '{file_name}' contains zero pages.",
                )
            doc.close()
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Malformed or unreadable PDF '{file_name}': {exc}",
            ) from exc
    else:
        try:
            with Image.open(io.BytesIO(file_bytes)) as img:
                img.verify()
        except (UnidentifiedImageError, Exception) as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Malformed or unreadable image '{file_name}': {exc}",
            ) from exc

    file_hash = hashlib.sha256(file_bytes).hexdigest()

    return ValidatedFile(
        file_name=file_name or "unnamed_invoice",
        mime_type=detected_mime,
        file_bytes=file_bytes,
        file_hash=file_hash,
        size_bytes=size_bytes,
    )