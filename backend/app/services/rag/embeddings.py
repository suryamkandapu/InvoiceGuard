from functools import lru_cache
from typing import List
from fastembed import TextEmbedding
from app.config import get_settings


@lru_cache()
def get_embedding_model() -> TextEmbedding:
    """Load and cache the local FastEmbed ONNX model once per process."""
    settings = get_settings()
    return TextEmbedding(model_name=settings.EMBEDDING_MODEL_NAME)


def embed_texts(texts: List[str]) -> List[List[float]]:
    """Generate 384-dimensional normalized embeddings for document chunks."""
    if not texts:
        return []
    model = get_embedding_model()
    return [vec.tolist() for vec in model.embed(texts)]


def embed_query(query: str) -> List[float]:
    """Generate a single 384-dimensional query embedding for pgvector similarity search."""
    cleaned = query.strip()
    if not cleaned:
        raise ValueError("Cannot embed an empty query string.")
    model = get_embedding_model()
    vec = next(model.embed([cleaned]))
    return vec.tolist()