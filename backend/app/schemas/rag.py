from typing import List, Literal, Optional
from pydantic import BaseModel, Field

ReferenceDocType = Literal[
    "contract",
    "purchase_order",
    "vendor_policy",
    "rate_card",
    "tax_rule",
]


class RagQueryRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=2000)
    invoice_id: Optional[str] = None


class RagCitation(BaseModel):
    document_id: str
    file_name: str
    document_type: str
    page_number: Optional[int] = None
    excerpt: str
    similarity: float


class RagQueryResponse(BaseModel):
    answer: str
    grounded: bool
    citations: List[RagCitation] = Field(default_factory=list)