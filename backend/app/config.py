from functools import lru_cache
from typing import List, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Application
    APP_NAME: str = "InvoiceGuard API"
    APP_ENV: str = "development"
    FRONTEND_ORIGIN: str = "http://localhost:3000"

    # Groq LLM Configuration
    GROQ_API_KEY: str = ""
    GROQ_API_KEY_SECONDARY: Optional[str] = None
    GROQ_EXTRACTION_MODEL: str = "openai/gpt-oss-120b"
    GROQ_RAG_MODEL: str = "openai/gpt-oss-20b"

    # FastEmbed Local Embedding Model
    EMBEDDING_MODEL_NAME: str = "BAAI/bge-small-en-v1.5"
    EMBEDDING_DIMENSION: int = 384

    # Supabase Configuration (Service Role Key - Backend Only)
    SUPABASE_URL: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_INVOICES_BUCKET: str = "invoices"
    SUPABASE_REFERENCE_BUCKET: str = "reference-docs"

    # Upload & Processing Limits
    MAX_UPLOAD_SIZE_MB: int = 10
    RAG_SIMILARITY_THRESHOLD: float = 0.55
    RAG_TOP_K: int = 5

    @property
    def max_upload_size_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    @property
    def groq_api_keys(self) -> List[str]:
        keys: List[str] = []
        if self.GROQ_API_KEY and self.GROQ_API_KEY.strip():
            keys.append(self.GROQ_API_KEY.strip())
        if self.GROQ_API_KEY_SECONDARY and self.GROQ_API_KEY_SECONDARY.strip():
            secondary = self.GROQ_API_KEY_SECONDARY.strip()
            if secondary not in keys:
                keys.append(secondary)
        return keys


@lru_cache()
def get_settings() -> Settings:
    return Settings()