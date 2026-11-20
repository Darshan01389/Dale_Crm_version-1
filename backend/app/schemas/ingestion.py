from typing import Optional, Dict, Any, List
from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, Field, EmailStr


class MultiSourceIngestRequest(BaseModel):
    """
    Standardized schema for ingesting leads from Website, WhatsApp, Forms, Social, Calls, Webhooks, or Manual input.
    """
    channel: str = Field(..., description="website, whatsapp, google_forms, social_media, voice_call, manual, webhook")
    source_platform: Optional[str] = Field("Universal Ingest", max_length=120)
    title: str = Field(..., min_length=1, max_length=500, description="Contact name or lead title")
    company_name: Optional[str] = Field(None, max_length=500)
    email: Optional[str] = Field(None, max_length=320)
    phone: Optional[str] = Field(None, max_length=64)
    notes: Optional[str] = Field(None, description="Message content, form submission body, inquiry text")
    occupation: Optional[str] = Field(None, max_length=120)
    education: Optional[str] = Field(None, max_length=120)
    age: Optional[float] = Field(None, ge=0, le=120)
    deal_value: Optional[float] = Field(None, ge=0)
    
    # Marketing and tracking attribution
    utm_source: Optional[str] = Field(None, max_length=120)
    utm_medium: Optional[str] = Field(None, max_length=120)
    utm_campaign: Optional[str] = Field(None, max_length=120)
    page_url: Optional[str] = Field(None, max_length=1024)
    
    # Interaction metadata
    channel_metadata: Optional[Dict[str, Any]] = None
    external_reference_id: Optional[str] = Field(None, max_length=100)
    occurred_at: Optional[datetime] = None


class IngestionResponse(BaseModel):
    success: bool
    lead_id: UUID
    is_duplicate: bool
    match_type: str  # 'none' | 'email_match' | 'phone_match' | 'name_company_match'
    interaction_id: Optional[UUID] = None
    normalized_email: Optional[str] = None
    normalized_phone: Optional[str] = None
    status: str
    message: str


class CustomerInteractionResponse(BaseModel):
    id: UUID
    lead_id: UUID
    channel: str
    interaction_type: str
    direction: str
    summary: Optional[str] = None
    content: str
    channel_metadata: Optional[Dict[str, Any]] = None
    occurred_at: datetime
    created_at: datetime

    class Config:
        from_attributes = True


class BatchIngestRequest(BaseModel):
    leads: List[MultiSourceIngestRequest]


class BatchIngestResponse(BaseModel):
    total: int
    created: int
    duplicates_updated: int
    errors: int
    results: List[IngestionResponse]
