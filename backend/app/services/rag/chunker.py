import re
from dataclasses import dataclass
from typing import List
from app.services.document_processor import PageText


@dataclass
class TextChunk:
    chunk_index: int
    page_number: int
    content: str


def _clean_text(text: str) -> str:
    """Normalize excessive blank lines and spaces while preserving paragraph breaks."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _split_page_text(
    text: str,
    chunk_size: int = 900,
    chunk_overlap: int = 150,
) -> List[str]:
    """Split a single page's text into overlapping chunks preferring sentence/newline breaks."""
    cleaned = _clean_text(text)
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: List[str] = []
    start = 0
    text_len = len(cleaned)

    while start < text_len:
        end = min(start + chunk_size, text_len)

        if end < text_len:
            # Prefer breaking cleanly on paragraph, newline, or sentence boundary
            window = cleaned[start:end]
            split_pos = max(
                window.rfind("\n\n"),
                window.rfind("\n"),
                window.rfind(". "),
                window.rfind("; "),
            )
            if split_pos > chunk_size // 2:
                end = start + split_pos + 1

        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)

        if end >= text_len:
            break
        start = max(end - chunk_overlap, start + 1)

    return chunks


def chunk_document_pages(
    pages: List[PageText],
    chunk_size: int = 900,
    chunk_overlap: int = 150,
) -> List[TextChunk]:
    """Chunk extracted document pages while preserving exact page numbers for citations."""
    all_chunks: List[TextChunk] = []
    idx = 0

    for page in pages:
        page_pieces = _split_page_text(
            page.text,
            chunk_size=chunk_size,
            chunk_overlap=chunk_overlap,
        )
        for piece in page_pieces:
            all_chunks.append(
                TextChunk(
                    chunk_index=idx,
                    page_number=page.page_number,
                    content=piece,
                )
            )
            idx += 1

    return all_chunks