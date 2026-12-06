from datetime import date
from decimal import Decimal
from typing import List, Literal, Optional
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
    # Vendor Information
    vendor_name: SourcedString = Field(default_factory=SourcedString)
    vendor_address: SourcedString = Field(default_factory=SourcedString)
    tax_id: SourcedString = Field(default_factory=SourcedString)

    # Invoice Information
    invoice_number: SourcedString = Field(default_factory=SourcedString)
    invoice_date: SourcedDate = Field(default_factory=SourcedDate)
    due_date: SourcedDate = Field(default_factory=SourcedDate)
    purchase_order_number: SourcedString = Field(default_factory=SourcedString)
    currency: SourcedString = Field(default_factory=SourcedString)

    # Financial Information
    subtotal: SourcedDecimal = Field(default_factory=SourcedDecimal)
    tax_amount: SourcedDecimal = Field(default_factory=SourcedDecimal)
    total_amount: SourcedDecimal = Field(default_factory=SourcedDecimal)
    amount_due: SourcedDecimal = Field(default_factory=SourcedDecimal)

    # Line Items
    line_items: List[ExtractedLineItem] = Field(default_factory=list)


class LineItemUpdate(BaseModel):
    description: Optional[str] = None
    quantity: Optional[Decimal] = None
    unit_price: Optional[Decimal] = None
    tax_rate: Optional[Decimal] = None
    line_total: Optional[Decimal] = None


class InvoicePatchRequest(BaseModel):
    vendor_name: Optional[str] = None
    vendor_address: Optional[str] = None
    tax_id: Optional[str] = None
    invoice_number: Optional[str] = None
    invoice_date: Optional[date] = None
    due_date: Optional[date] = None
    purchase_order_number: Optional[str] = None
    currency: Optional[str] = None
    subtotal: Optional[Decimal] = None
    tax_amount: Optional[Decimal] = None
    total_amount: Optional[Decimal] = None
    amount_due: Optional[Decimal] = None
    line_items: Optional[List[LineItemUpdate]] = None
    reason: Optional[str] = "Manual clerk correction"


class ApproveRequest(BaseModel):
    override_reason: Optional[str] = None


class RejectRequest(BaseModel):
    reason: str = Field(..., min_length=3, description="Mandatory reason for rejecting an invoice")


class DuplicateDecisionRequest(BaseModel):
    decision: Literal["confirm_duplicate", "not_duplicate"]
    related_invoice_id: str
    reason: Optional[str] = None