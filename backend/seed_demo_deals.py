import sys
import os
import uuid
import random
from datetime import date, datetime, timedelta

# Add backend to path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from app.core.database import SessionLocal
from app.models.user import User
from app.models.lead import Lead
from app.models.deal import Deal
from app.models.pipeline_stage import PipelineStage

demo_deals_data = [
    {
        "title": "Reliance Retail - Omnichannel Voice & WhatsApp Rollout",
        "company": "Reliance Industries",
        "amount": 1500000.0,
        "stage_key": "negotiation",
        "prob": 0.85,
        "notes": "Final procurement review. Evaluating Q3 enterprise SLA."
    },
    {
        "title": "TCS - Global Autonomous Revenue Engine",
        "company": "Tata Consultancy Services",
        "amount": 2500000.0,
        "stage_key": "proposal_sent",
        "prob": 0.70,
        "notes": "Sent customized RFP proposal including local Whisper transcription."
    },
    {
        "title": "Infosys - WebRTC Softphone Multi-Seat License",
        "company": "Infosys",
        "amount": 850000.0,
        "stage_key": "needs_defined",
        "prob": 0.50,
        "notes": "Defined technical specs: requires zero per-seat telephony tax."
    },
    {
        "title": "Wipro - In-Call AI Assistant Pilot (50 Reps)",
        "company": "Wipro",
        "amount": 1200000.0,
        "stage_key": "contact_made",
        "prob": 0.35,
        "notes": "Completed initial discovery call. Executive demo scheduled."
    },
    {
        "title": "HCL Technologies - Enterprise Autonomous CRM Expansion",
        "company": "HCL Technologies",
        "amount": 1800000.0,
        "stage_key": "closed_won",
        "prob": 1.0,
        "notes": "Contract signed! Razorpay dynamic settlement confirmed."
    },
    {
        "title": "Mahindra - Field Sales WhatsApp Ingestion",
        "company": "Mahindra & Mahindra",
        "amount": 950000.0,
        "stage_key": "new_lead",
        "prob": 0.20,
        "notes": "Inbound inquiry via website. High intent lead score."
    },
    {
        "title": "Larsen & Toubro - Revenue OS Implementation",
        "company": "Larsen & Toubro",
        "amount": 3200000.0,
        "stage_key": "proposal_sent",
        "prob": 0.65,
        "notes": "Executive committee reviewing ROI model vs legacy Salesforce."
    },
    {
        "title": "Bajaj Auto - Acoustic Prosody & CHI Pilot",
        "company": "Bajaj Auto",
        "amount": 750000.0,
        "stage_key": "negotiation",
        "prob": 0.80,
        "notes": "Pricing objection handled via TCO battlecard. Reviewing terms."
    },
    {
        "title": "Bharti Airtel - Enterprise Tier Annual Contract",
        "company": "Bharti Airtel",
        "amount": 2200000.0,
        "stage_key": "closed_won",
        "prob": 1.0,
        "notes": "Annual prepaid contract successfully finalized."
    },
    {
        "title": "Sun Pharma - Omnichannel Healthcare Rep System",
        "company": "Sun Pharma",
        "amount": 1650000.0,
        "stage_key": "needs_defined",
        "prob": 0.55,
        "notes": "Demonstrated WhatsApp Simulator and AI Agent. Very enthusiastic."
    }
]

def seed_deals():
    db = SessionLocal()
    try:
        users = db.query(User).all()
        if not users:
            print("No users found.")
            return

        stages = {s.stage_key: s for s in db.query(PipelineStage).all()}
        if not stages:
            print("No pipeline stages found.")
            return

        leads = db.query(Lead).all()
        
        # Check existing deals
        existing_count = db.query(Deal).count()
        if existing_count >= len(demo_deals_data):
            print(f"Deals already seeded ({existing_count} deals). Skipping.")
            return

        added = 0
        for i, data in enumerate(demo_deals_data):
            # Pick a stage
            stage = stages.get(data["stage_key"])
            if not stage:
                stage = list(stages.values())[i % len(stages)]

            # Pick a user
            user = users[i % len(users)]

            # Match lead if possible
            lead_id = None
            for l in leads:
                if data["company"].lower() in (l.lead_company_name or "").lower():
                    lead_id = l.id
                    break
            if not lead_id and leads:
                lead_id = leads[i % len(leads)].id

            close_date = date.today() + timedelta(days=random.randint(7, 60))
            is_won = stage.stage_key == "closed_won"
            is_lost = stage.stage_key == "closed_lost"

            deal = Deal(
                id=uuid.uuid4(),
                owner_id=user.id,
                lead_id=lead_id,
                title=data["title"],
                stage_id=stage.id,
                amount=data["amount"],
                currency="INR",
                probability=data["prob"],
                expected_close_date=close_date,
                closed_at=datetime.utcnow() if (is_won or is_lost) else None,
                outcome="won" if is_won else ("lost" if is_lost else "open"),
                notes=data["notes"],
                created_at=datetime.utcnow() - timedelta(days=random.randint(1, 14))
            )
            db.add(deal)
            added += 1

        db.commit()
        print(f"Successfully seeded {added} realistic enterprise deals for Kanban & Forecast!")

    except Exception as e:
        db.rollback()
        print(f"Error seeding deals: {e}")
    finally:
        db.close()

if __name__ == "__main__":
    seed_deals()
