import io
from dataclasses import dataclass, field
from typing import List, Literal
import fitz  # PyMuPDF
from PIL import Image
from app.services.ocr_service import (
    extract_text_from_image_bytes,
    extract_text_from_pil_image,
)

MIN_DIGITAL_TEXT_CHARS = 30
MIN_USABLE_TEXT_CHARS = 15


@dataclass
class PageText:
    page_number: int
    text: str
    method: Literal["pdf_text", "ocr"]


@dataclass
class ProcessedDocument:
    raw_text: str
    pages: List[PageText] = field(default_factory=list)
    extraction_method: Literal["pdf_text", "ocr", "hybrid"] = "pdf_text"
    page_count: int = 1
    has_usable_text: bool = False


def process_document(file_bytes: bytes, mime_type: str) -> ProcessedDocument:
    """
    Extract page-wise text from a PDF (digital, scanned, or hybrid) or image.
    Never silently discards pages.
    """
    if mime_type in ("image/png", "image/jpeg", "image/webp"):
        text = extract_text_from_image_bytes(file_bytes)
        pages = [PageText(page_number=1, text=text, method="ocr")]
        raw_text = f"--- Page 1 ---\n{text}" if text else ""
        usable = len(text.strip()) >= MIN_USABLE_TEXT_CHARS
        return ProcessedDocument(
            raw_text=raw_text,
            pages=pages,
            extraction_method="ocr",
            page_count=1,
            has_usable_text=usable,
        )

    # PDF Processing (page-by-page inspection)
    doc = fitz.open(stream=file_bytes, filetype="pdf")
    pages: List[PageText] = []
    methods_used: set[str] = set()

    try:
        for idx in range(doc.page_count):
            page_num = idx + 1
            page = doc.load_page(idx)
            digital_text = page.get_text("text").strip()

            if len(digital_text) >= MIN_DIGITAL_TEXT_CHARS:
                pages.append(
                    PageText(page_number=page_num, text=digital_text, method="pdf_text")
                )
                methods_used.add("pdf_text")
            else:
                # Scanned page: render at 250 DPI and run Tesseract OCR
                pix = page.get_pixmap(dpi=250)
                img = Image.open(io.BytesIO(pix.tobytes("png")))
                ocr_text = extract_text_from_pil_image(img)
                pages.append(
                    PageText(page_number=page_num, text=ocr_text, method="ocr")
                )
                methods_used.add("ocr")
    finally:
        page_count = doc.page_count
        doc.close()

    if methods_used == {"pdf_text"}:
        overall_method: Literal["pdf_text", "ocr", "hybrid"] = "pdf_text"
    elif methods_used == {"ocr"}:
        overall_method = "ocr"
    else:
        overall_method = "hybrid"

    formatted_pages = [
        f"--- Page {p.page_number} ---\n{p.text}" for p in pages if p.text.strip()
    ]
    raw_text = "\n\n".join(formatted_pages)
    total_chars = sum(len(p.text.strip()) for p in pages)

    return ProcessedDocument(
        raw_text=raw_text,
        pages=pages,
        extraction_method=overall_method,
        page_count=page_count,
        has_usable_text=total_chars >= MIN_USABLE_TEXT_CHARS,
    )