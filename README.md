# Dale CRM — Explainable Multimodal Sales Intelligence & Controlled Agentic Platform

> **Version 2.0** — Complete architecture upgrade with 10 intelligence modules  
> Built on the existing DalelQ/Dale CRM foundation • Python 3.13 / FastAPI / React 18

---

## Table of Contents

1. [Executive Overview](#1-executive-overview)
2. [What's New in Version 2.0](#2-whats-new-in-version-20)
3. [System Architecture](#3-system-architecture)
4. [Database Schema](#4-database-schema)
5. [API Reference](#5-api-reference)
6. [Intelligence Modules](#6-intelligence-modules)
7. [Frontend Guide](#7-frontend-guide)
8. [Local Setup & Running](#8-local-setup--running)
9. [Environment Configuration](#9-environment-configuration)
10. [Testing](#10-testing)
11. [Deployment](#11-deployment)
12. [Security & RBAC](#12-security--rbac)

---

## 1. Executive Overview

Dale CRM is an **Explainable Multimodal Sales Intelligence and Controlled Agentic CRM Platform**. It transforms raw customer interactions — from phone calls, webhooks, WhatsApp, emails, and web forms — into grounded, explainable, and actionable sales intelligence.

### Core Capabilities

| Capability | Description |
|---|---|
| **Intelligent Lead Scoring** | Two independent outputs: ML conversion probability (0–100%) and dynamic priority (High/Medium/Low) with SHAP explanations |
| **Conversation Intelligence** | Aspect-based sentiment across 6 domains, intent detection, objection identification, and automatic summarization |
| **Explainable AI** | SHAP waterfall decomposition — every prediction shows exactly why a lead scored as it did |
| **Controlled Agent Orchestration** | Predefined safe tools, idempotency, role enforcement, and mandatory human approval for consequential actions |
| **Multi-Source Ingestion** | Webhooks, WhatsApp, voice calls, emails, manual entry — all normalized and deduplicated |
| **Model Monitoring** | Real-time F1, ROC-AUC, approval rates, drift detection, and supervised retraining |

---

## 2. What's New in Version 2.0

### New vs Upgraded Feature Matrix

| Feature | V1 Status | V2 Status |
|---|---|---|
| Lead CRUD & Pipeline | ✅ Working | ✅ Preserved |
| WebRTC Voice Calling | ✅ Working | ✅ Preserved |
| Faster-Whisper Transcription | ✅ Working | ✅ Enhanced (integrated with Conversation Intelligence) |
| Basic Sentiment Analysis | ✅ Working | ✅ Upgraded to 6-domain aspect-based analysis |
| JWT Auth & RBAC | ✅ Working | ✅ Preserved & extended |
| Webhook Ingestion | ✅ Working | ✅ Preserved |
| **ML Conversion Probability** | ❌ Missing | ✅ **NEW** — RandomForest/GradientBoosting/LR with SHAP |
| **Dynamic Lead Priority** | ❌ Missing | ✅ **NEW** — Multi-factor matrix (recency, intent, pipeline, engagement, sentiment) |
| **Explainable AI (SHAP)** | ❌ Missing | ✅ **NEW** — SHAP waterfall, accelerators vs. friction factors |
| **Controlled Agent Orchestration** | ❌ Missing | ✅ **NEW** — Predefined tool registry, idempotency, approval gating |
| **Human Approval Workflow** | ❌ Missing | ✅ **NEW** — Approve/Reject queue, execution verification |
| **Decision Engine** | ❌ Missing | ✅ **NEW** — 5 grounded recommendation types |
| **Model Monitoring** | ❌ Missing | ✅ **NEW** — F1, ROC-AUC, drift, approval rates |
| **Audit Logging** | ❌ Missing | ✅ **NEW** — Tamper-evident, every action logged |
| **Multi-Source Ingestion Service** | ❌ Missing | ✅ **NEW** — Normalisation, deduplication, identity matching |
| **Intelligence Hub Frontend** | ❌ Missing | ✅ **NEW** — 8-tab enterprise dashboard |

---

## 3. System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    DALE CRM v2.0 ARCHITECTURE                   │
├─────────────────────────────────────────────────────────────────┤
│  INGESTION LAYER                                                 │
│  Webhooks │ WhatsApp │ Voice Calls │ Emails │ Manual │ Forms    │
│           └──────────────────┬─────────────────────────         │
│                   IngestionService (normalise, deduplicate)      │
├───────────────────────────────────────────────────────────────  │
│  INTELLIGENCE LAYER                                             │
│  ┌──────────────────┐  ┌──────────────────┐                    │
│  │ ConversionEngine │  │  PriorityEngine  │  ← INDEPENDENT     │
│  │ RandomForest/GB  │  │  Multi-Factor    │                    │
│  │ SHAP Explanations│  │  Matrix Scoring  │                    │
│  └──────────────────┘  └──────────────────┘                    │
│  ┌──────────────────────────────────────────┐                  │
│  │      ConversationIntelligenceEngine      │                  │
│  │  Sentiment │ Aspects │ Intent │ Summary  │                  │
│  └──────────────────────────────────────────┘                  │
│  ┌──────────────────────────────────────────┐                  │
│  │          XAIService (SHAP)               │                  │
│  │  Accelerators │ Friction │ NL Synthesis  │                  │
│  └──────────────────────────────────────────┘                  │
├─────────────────────────────────────────────────────────────────┤
│  ORCHESTRATION LAYER                                            │
│  DecisionEngine → AgentOrchestrator → HumanApproval Queue      │
│       │                 │                      │                │
│  Recommendations   Tool Registry           Approve/Reject       │
│                   (5 safe tools)          + Post-Exec Verify    │
├─────────────────────────────────────────────────────────────────┤
│  DATA LAYER                                                     │
│  PostgreSQL (primary) / SQLite (fallback) via SQLAlchemy 2.0   │
│  30+ models │ Multi-tenant isolation │ Alembic migrations       │
├─────────────────────────────────────────────────────────────────┤
│  API LAYER — FastAPI + Pydantic v2                              │
│  40+ REST endpoints │ JWT auth │ Rate limiting │ CORS           │
├─────────────────────────────────────────────────────────────────┤
│  FRONTEND — React 18 + Vite + Tailwind CSS                      │
│  Intelligence Hub │ Approval Center │ Pipeline │ Analytics      │
└─────────────────────────────────────────────────────────────────┘
```

---

## 4. Database Schema

### New Intelligence Models (v2.0)

| Model | Table | Purpose |
|---|---|---|
| `CustomerInteraction` | `customer_interactions` | Complete interaction history (call, email, chat) |
| `LeadPrediction` | `lead_predictions` | ML conversion probability + SHAP values |
| `LeadPriorityHistory` | `lead_priority_history` | Dynamic priority changes over time |
| `ConversationInsight` | `conversation_insights` | Aspect-based sentiment, intent, objections, summary |
| `AgentTask` | `agent_tasks` | AI agent task queue |
| `AgentAction` | `agent_actions` | Individual tool invocations with arguments |
| `ActionApproval` | `action_approvals` | Human approval/rejection records |
| `AuditLog` | `audit_logs` | Tamper-evident action history |
| `ModelVersion` | `model_versions` | ML model version tracking |
| `ModelEvaluation` | `model_evaluations` | F1, ROC-AUC, precision, recall per version |
| `UserFeedback` | `user_feedback` | Conversion outcome feedback for retraining |

### Existing Models (preserved)

`User`, `Company`, `Team`, `Lead`, `Deal`, `Activity`, `PipelineStage`, `VoiceRecording`, `LeadSource`, `WebhookLog`, `AutomationRule`, `Campaign`, `Task`, `CalendarEvent`, and 10+ more.

---

## 5. API Reference

### Intelligence Routes (`/api/intelligence/`)

| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `POST` | `/ingest` | Multi-source lead ingestion | ✅ |
| `POST` | `/leads/{lead_id}/predict-conversion` | Run ML conversion probability | ✅ |
| `POST` | `/leads/{lead_id}/priority` | Compute dynamic lead priority | ✅ |
| `POST` | `/leads/{lead_id}/analyze-conversation` | Aspect-based sentiment + intent | ✅ |
| `GET` | `/leads/{lead_id}/explain` | SHAP explanation for latest prediction | ✅ |
| `POST` | `/leads/{lead_id}/recommend` | Context-aware decision engine | ✅ |
| `POST` | `/leads/{lead_id}/agent-task` | Create a controlled agent task | ✅ Admin/Manager |
| `GET` | `/approvals/pending` | List pending human approvals | ✅ |
| `POST` | `/approvals/{action_id}/approve` | Approve an agent action | ✅ Manager+ |
| `POST` | `/approvals/{action_id}/reject` | Reject an agent action | ✅ Manager+ |
| `GET` | `/approvals/history` | Approval history with outcomes | ✅ |
| `GET` | `/monitoring/metrics` | F1, ROC-AUC, approval rates | ✅ Admin |
| `POST` | `/monitoring/retrain` | Trigger supervised model retraining | ✅ Admin |
| `GET` | `/audit-logs` | Paginated tamper-evident audit log | ✅ Admin |
| `POST` | `/feedback/{lead_id}` | Submit conversion outcome feedback | ✅ |
| `GET` | `/leads/{lead_id}/priority-history` | Historical priority changes | ✅ |
| `GET` | `/leads/{lead_id}/interactions` | Complete interaction history | ✅ |

### Core CRM Routes (preserved from v1)

| Prefix | Description |
|---|---|
| `/auth` | JWT authentication, registration, password reset |
| `/leads` | Lead CRUD, search, filter, CSV export |
| `/deals` | Deal management, pipeline stages |
| `/activities` | Email, call, note logging |
| `/voice` | WebRTC signaling, Whisper transcription, objection detection |
| `/webhooks` | Webhook receiver, logs, retry |
| `/analytics` | Leaderboard, gamification, pipeline analytics |
| `/automation` | Rule-based drip sequences |
| `/tasks` | Task management with reminders |

---

## 6. Intelligence Modules

### Module 3: ML Conversion Probability

**File:** `backend/app/ml/conversion_engine.py`

- **Models trained:** RandomForestClassifier, GradientBoostingClassifier, LogisticRegression (baseline)
- **Champion selection:** Best F1-score on stratified 20% holdout
- **Features used:**
  - Lead source, pipeline stage, days since creation
  - Interaction count, email count, call count
  - Average sentiment score, last sentiment
  - Recency score, engagement depth
- **Preprocessing:** `ColumnTransformer` with `StandardScaler` (numeric) + `OneHotEncoder` (categorical)
- **Model persistence:** `backend/models/champion_bundle.pkl`
- **Output:** `{"conversion_probability": 0.73, "model_version": "v2", "confidence": "HIGH"}`

### Module 4: Dynamic Lead Priority

**File:** `backend/app/ml/priority_engine.py`

**Completely independent from conversion probability.** Uses a weighted multi-factor matrix:

| Factor | Weight |
|---|---|
| Recency score | 25% |
| Conversion probability | 20% |
| Intent score | 20% |
| Engagement depth | 15% |
| Pipeline velocity | 10% |
| Sentiment score | 10% |

**Output:** `{"priority": "High", "priority_score": 82.4, "urgency": "URGENT", "reasons": ["High intent signals", "Recent positive interaction", ...]}`

### Module 5: Conversation Intelligence

**File:** `backend/app/ml/conversation_intelligence.py`

**6 Sentiment Aspects analyzed:**
- `product_quality` — Feature satisfaction, reliability mentions
- `pricing` — Cost concerns, budget objections, value perception
- `customer_service` — Support experience, response quality
- `delivery` — Timeline, logistics, fulfilment
- `product_requirements` — Fit, customization, compatibility
- `competitor_comparison` — Competitive mentions, alternatives

**Intent Detection:** Purchasing, Research, Comparison, Complaint, Support, Referral, Pricing Inquiry

**Objection Types:** Budget, Timeline, Competitor, Authority, Feature Gap

### Module 6: Explainable AI (SHAP)

**File:** `backend/app/ml/xai_service.py`

- Uses `shap.TreeExplainer` for tree-based models, `shap.LinearExplainer` for Logistic Regression
- Decomposes every prediction into **positive accelerators** and **negative friction factors**
- Synthesizes human-readable natural language explanation
- Example output:
  ```json
  {
    "accelerators": ["Multiple recent call interactions (+0.18)", "High pipeline stage (+0.12)"],
    "friction": ["No email contact recorded (-0.09)", "Lead age over 60 days (-0.07)"],
    "summary": "This lead scores 73% conversion probability primarily because of strong recent call engagement..."
  }
  ```

### Module 7: Decision Engine

**File:** `backend/app/services/decision_engine.py`

Five recommendation types grounded in actual CRM records:

| Recommendation | Trigger Condition |
|---|---|
| `FOLLOW_UP_REQUIRED` | Last interaction > 7 days AND priority ≥ Medium |
| `REVIEW_NEGATIVE_INTERACTION` | Sentiment < -0.3 in last 3 interactions |
| `PRIORITIZE_HIGH_INTENT` | Intent = Purchasing AND priority = High |
| `ASSIGN_SALES_REP` | No owner assigned AND conversion probability > 60% |
| `SCHEDULE_REMINDER` | Follow-up date overdue or not set |

### Module 8: Controlled Agent Orchestration

**File:** `backend/app/services/agent_orchestrator.py`

**Predefined Safe Tool Registry:**

| Tool | Description | Consequential? |
|---|---|---|
| `assign_lead` | Assign lead to sales rep | ✅ Requires approval |
| `schedule_follow_up` | Create follow-up task | ❌ Auto-execute |
| `update_pipeline_stage` | Move deal stage | ✅ Requires approval |
| `create_reminder` | Set a CRM reminder | ❌ Auto-execute |
| `log_interaction_summary` | Record interaction | ❌ Auto-execute |

**Security guarantees:**
- No arbitrary SQL execution
- All tool arguments validated with Pydantic
- Idempotency via SHA-256 hash of `(tool_name + args + task_id)`
- Role-based permission enforcement before execution
- Complete AuditLog entry for every proposal and execution

---

## 7. Frontend Guide

### Intelligence Hub (`/intelligence`)

The Intelligence Hub is the central UI for all v2.0 features, accessible from the sidebar.

**8 Tabs:**

| Tab | Key Features |
|---|---|
| **Scoring & Priority** | Enter lead ID → see conversion % + priority score + urgency badge |
| **Conversation Intelligence** | Paste transcript → 6-aspect radar + intent + objections + summary |
| **Explainable AI** | SHAP accelerators (green) and friction factors (red) with bar chart |
| **Decisions & Action Dispatch** | Run decision engine → approve/dispatch agent actions |
| **Human Approval Center** | Pending queue + approve/reject + history table |
| **Multi-Source Ingestion Studio** | Form to ingest leads from any source with deduplication feedback |
| **Model Monitoring & Retraining** | F1/ROC-AUC gauges + approval rates + trigger retraining |
| **Audit Logs** | Paginated tamper-evident log with actor/action/outcome columns |

### Existing Pages (preserved)

- **Dashboard** — Pipeline overview, recent activity, conversion funnel
- **Leads** — Table with search, filter, CSV export, duplicate detection
- **Deals** — Kanban pipeline board
- **Activities** — Interaction history, email inbound, call logs
- **Analytics** — Leaderboard, gamification, quota tracking
- **Voice** — WebRTC dialer, live transcription, objection battlecards
- **Automation** — Drip sequence rule builder
- **Calendar** — Scheduled events and reminders

---

## 8. Local Setup & Running

### Prerequisites

- Python 3.10+
- Node.js 18+ and npm
- PostgreSQL 14+ (optional — SQLite fallback is automatic)

### Quick Start (Windows)

```powershell
# 1. Clone the repository
git clone https://github.com/Darshan01389/Dale_Crm_version-1
cd Dale_Crm_version-1

# 2. Run the automated startup script
.\start.ps1
```

The `start.ps1` script:
1. Creates Python virtual environment
2. Installs all backend dependencies
3. Installs frontend dependencies
4. Starts FastAPI backend on `http://localhost:8000`
5. Starts React frontend on `http://localhost:5173`

### Manual Setup

```powershell
# Backend
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload

# Frontend (separate terminal)
cd frontend
npm install
npm run dev
```

### Database

- **PostgreSQL (recommended):** Set `DATABASE_URL` in `backend/.env`
- **SQLite (automatic fallback):** No configuration needed — creates `backend/dale_crm_fallback.db`

---

## 9. Environment Configuration

Create `backend/.env`:

```env
# Database
DATABASE_URL=postgresql://postgres:password@localhost:5432/dale_crm

# JWT
SECRET_KEY=your-256-bit-secret-key-here
ACCESS_TOKEN_EXPIRE_MINUTES=60

# AI/LLM (optional — features degrade gracefully without these)
OLLAMA_BASE_URL=http://localhost:11434
OPENAI_API_KEY=sk-...

# Whisper Model Size
WHISPER_MODEL_SIZE=base

# External Integrations (optional)
WHATSAPP_API_TOKEN=your-token
WHATSAPP_PHONE_NUMBER_ID=your-id
SENTRY_DSN=https://...

# CORS
ALLOWED_ORIGINS=http://localhost:5173,https://your-domain.com
```

> **Note:** The application starts and runs without any external API keys. Features requiring external services (WhatsApp, OpenAI) display configuration instructions when keys are missing.

---

## 10. Testing

### Run All Tests

```powershell
cd backend
python -m pytest tests/ -v
```

### Test Files

| File | Tests | Coverage |
|---|---|---|
| `test_intelligence_platform.py` | 9 | ML scoring, conversation intelligence, SHAP, agent orchestration, approval workflow |
| `test_research_extension.py` | 4 | Research module, extension API |
| `test_xai_attribution.py` | 4 | SHAP attribution, XAI service |
| `test_rfm_engine.py` | 4 | RFM scoring engine |
| `test_voice_acoustic.py` | 5 | Acoustic feature extraction, Whisper fallback |
| `test_webhooks.py` | 3 | Webhook ingestion, invalid/inactive source |
| `test_leads.py` | 1 | Lead CRUD, duplicate detection, search |
| `test_enterprise_features.py` | 1 | CSV export, leaderboard, objection detection, drip simulation |

**Total: 31 tests**

### Test Environment

Tests automatically use SQLite (`test.db`) when PostgreSQL is unavailable. The `TESTING=True` environment variable disables background ML warmup and job schedulers to prevent hangs.

---

## 11. Deployment

### Docker Compose

```bash
docker-compose up -d
```

The `docker-compose.yml` starts:
- `postgres` — PostgreSQL 15 database
- `backend` — FastAPI on port 8000
- `frontend` — Nginx serving the Vite build on port 80
- `nginx` — Reverse proxy (optional)

### Production Build

```powershell
# Build frontend
cd frontend
npm run build
# Output: frontend/dist/

# Start backend with production settings
cd backend
uvicorn main:app --host 0.0.0.0 --port 8000 --workers 4
```

---

## 12. Security & RBAC

### Role Hierarchy

| Role | Permissions |
|---|---|
| `Owner / Admin` | Full access to all features, audit logs, model retraining |
| `Manager` | Approve/reject agent actions, view all leads, analytics |
| `Team Lead` | Manage team leads, view team analytics |
| `Sales Rep` | Own leads and deals, log activities |

### Security Guarantees

- **JWT authentication** on all protected endpoints
- **Multi-tenant isolation** — Users can only access their company's data
- **Input validation** — All inputs validated with Pydantic v2 models
- **Agent safety** — No arbitrary SQL; all agent tools are predefined
- **Idempotency** — Agent actions keyed by SHA-256 to prevent duplicates
- **Audit logging** — Every action recorded with actor, timestamp, and outcome
- **Rate limiting** — SlowAPI rate limiter on sensitive endpoints
- **Secret management** — All credentials via environment variables only

---

## Intelligence Module Files

```
backend/
├── app/
│   ├── ml/
│   │   ├── conversion_engine.py     # ML conversion probability (Module 3)
│   │   ├── priority_engine.py       # Dynamic priority scoring (Module 4)
│   │   ├── conversation_intelligence.py  # Aspect sentiment + intent (Module 5)
│   │   └── xai_service.py          # SHAP explainability (Module 6)
│   ├── services/
│   │   ├── ingestion_service.py    # Multi-source ingestion (Module 1)
│   │   ├── decision_engine.py      # Context-aware decisions (Module 7)
│   │   ├── agent_orchestrator.py   # Controlled agent (Module 8)
│   │   └── monitoring_service.py   # Feedback & monitoring (Module 10)
│   ├── models/
│   │   └── intelligence.py         # 11 new DB models (Module 2)
│   ├── schemas/
│   │   └── ingestion.py            # Pydantic schemas
│   └── routes/
│       └── intelligence_routes.py  # 17 API endpoints
frontend/
└── src/
    └── pages/
        └── IntelligenceHub.jsx     # 8-tab intelligence dashboard
```

---

*Dale CRM v2.0 — Built with ❤️ for intelligent, explainable, and controlled sales automation.*
