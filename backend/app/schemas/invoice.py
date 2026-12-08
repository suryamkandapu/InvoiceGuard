from datetime import date
from decimal import Decimal
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class SourcedString(BaseModel):
    value: Optional[str] = None
    source_text: Optional[str] = None
    verified: bool = False
    warning: Optional[str] = None


class SourcedDecimal(BaseModel):
    value: Optional[Decimal] = None
    source_text: Optional[str] = None
    verified: bool = False
    warning: Optional[str] = None


class SourcedDate(BaseModel):
    value: Optional[date] = None
    source_text: Optional[str] = None
    verified: bool = False
    warning: Optional[str] = None


class ExtractedLineItem(BaseModel):
    description: Optional[str] = None
    quantity: Optional[Decimal] = None
    unit_price: Optional[Decimal] = None
    tax_rate: Optional[Decimal] = None
    line_total: Optional[Decimal] = None
    source_text: Optional[str] = None
    verified: bool = False
    warning: Optional[str] = None


class LLMInvoiceExtraction(BaseModel):
    vendor_name: SourcedString = Field(default_factory=SourcedString)
    vendor_address: SourcedString = Field(default_factory=SourcedString)
    tax_id: SourcedString = Field(default_factory=SourcedString)

    invoice_number: SourcedString = Field(default_factory=SourcedString)
    invoice_date: SourcedDate = Field(default_factory=SourcedDate)
    due_date: SourcedDate = Field(default_factory=SourcedDate)
    purchase_order_number: SourcedString = Field(default_factory=SourcedString)
    currency: SourcedString = Field(default_factory=SourcedString)

    subtotal: SourcedDecimal = Field(default_factory=SourcedDecimal)
    tax_amount: SourcedDecimal = Field(default_factory=SourcedDecimal)
    discount_amount: SourcedDecimal = Field(default_factory=SourcedDecimal)
    total_amount: SourcedDecimal = Field(default_factory=SourcedDecimal)
    amount_due: SourcedDecimal = Field(default_factory=SourcedDecimal)

    line_items: List[ExtractedLineItem] = Field(default_factory=list)


class LineItemUpdate(BaseModel):
    description: Optional[str] = None
    quantity: Optional[float] = None
    unit_price: Optional[float] = None
    tax_rate: Optional[float] = None
    line_total: Optional[float] = None
    source_quote: Optional[str] = None


class HumanReviewRequest(BaseModel):
    vendor_name: Optional[str] = None
    vendor_tax_id: Optional[str] = None
    invoice_number: Optional[str] = None
    purchase_order_number: Optional[str] = None
    invoice_date: Optional[str] = None
    due_date: Optional[str] = None
    currency: Optional[str] = None
    subtotal: Optional[float] = None
    tax_amount: Optional[float] = None
    discount_amount: Optional[float] = None
    total_amount: Optional[float] = None
    status: Optional[str] = None  # "approved" | "rejected" | "needs_review" | "flagged"
    reviewer_notes: Optional[str] = None
    override_critical: bool = False
    override_reason: Optional[str] = None
    line_items: Optional[List[LineItemUpdate]] = None


class PaymentStatusUpdateRequest(BaseModel):
    payment_status: Literal["unpaid", "paid"]


class PaginatedInvoicesResponse(BaseModel):
    items: List[Dict[str, Any]]
    page: int
    limit: int
    total: int
    total_pages: int
    has_next: bool
    has_prev: bool


class InvoiceDetailResponse(BaseModel):
    id: str
    file_name: str
    file_url: Optional[str] = None
    mime_type: Optional[str] = None
    status: str
    payment_status: str = "unpaid"
    vendor_name: Optional[str] = None
    vendor_tax_id: Optional[str] = None
    invoice_number: Optional[str] = None
    purchase_order_number: Optional[str] = None
    invoice_date: Optional[str] = None
    due_date: Optional[str] = None
    currency: str = "USD"
    subtotal: Optional[float] = None
    tax_amount: Optional[float] = None
    discount_amount: Optional[float] = None
    total_amount: Optional[float] = None
    reviewer_notes: Optional[str] = None
    reviewed_at: Optional[str] = None
    extracted_json: Dict[str, Any] = Field(default_factory=dict)
    line_items: List[Dict[str, Any]] = Field(default_factory=list)
    verification_logs: List[Dict[str, Any]] = Field(default_factory=list)
    created_at: str
    updated_at: str