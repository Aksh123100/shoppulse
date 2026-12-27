# ShopPulse

> AI-native Mini CRM for consumer brands. ShopPulse continuously scans your customer base, surfaces revenue opportunities ranked by urgency and rupee value, and helps you act on them — all powered by a ReAct AI agent loop.

## Live Demo

| Service | URL |
|---------|-----|
| Frontend | https://shoppulse-rho.vercel.app |
| Backend API | https://shoppulse-ujyu.onrender.com |
| Channel Stub | https://shoppulse-1.onrender.com |

## What it does

- **Live customer map** — One coffee bean per customer (Three.js), grouped by lifecycle stage. Drift, pulses and gold beans are driven by real customer and campaign data. Phones and browsers without WebGL get a flat 2D version.
- **Agent panel** — Three revenue opportunities from pure SQL. Open one and the agent selects the customers, checks past campaigns and drafts a message, streaming each step. You approve, edit or skip. Nothing is sent without approval.
- **Plan a campaign** — The same agent in a chat: it proposes a plan, creates the campaign when you agree, and waits for approval to send.
- **Campaign results** — One bean per customer at each step from delivered to ordered, updating while callbacks arrive.
- **Replies** — Simple replies and unsubscribes are answered automatically; complaints wait for a person.
- **Customer Lifecycle** — Health scores and lifecycle stages (new → growing → loyal → at_risk → churned) update automatically on every purchase callback.

## Structure

```
shoppulse/
├── backend/          FastAPI + SQLAlchemy + PostgreSQL + AI agents
│   ├── app/api/
│   │   ├── agent.py          ReAct agent loop (Groq, 8 tools, run_in_executor)
│   │   ├── watching_agent.py APScheduler — 4 background jobs at 60s intervals
│   │   ├── opportunities.py  Serves from WatchingAgent cache, SQL fallback
│   │   ├── campaigns.py      CRUD + /send dispatch via BackgroundTasks
│   │   └── callbacks.py      Delivery + reply callbacks, lifecycle updates
│   └── app/core/
│       └── seed.py           500 customers, ~1800 orders, 12 campaigns
├── channel-stub/     Simulated WhatsApp/SMS — 82% delivery, 45% open, 35% purchase, 15% reply
└── frontend/         React + Vite + TailwindCSS
    └── src/
        ├── map/       Bean simulation with 3D and 2D renderers
        ├── agent/     Agent panel, live steps, phone, campaign state
        ├── pages/     Live map, Campaigns, Plan, Customers, Replies
        └── demo/      In-browser sample backend, preview builds only
```

## Running locally

### Prerequisites

| Requirement | Version | Download |
|-------------|---------|----------|
| Python | 3.11 or 3.12 | https://python.org/downloads |
| Node.js | 18+ | https://nodejs.org |
| PostgreSQL | 14+ | https://postgresql.org/download |
| Git | any | https://git-scm.com |

Get a free Groq API key at https://console.groq.com.

> **Note:** This project uses Groq's free tier (8,000 tokens/min, 30 requests/min). If the AI agent stops responding or returns an error, the rate limit may be temporarily exhausted — wait a minute and try again. The opportunity feed and all non-AI features will continue working normally since they run on pure SQL.

---

### 1. Clone the repo

```bash
git clone https://github.com/Aksh123100/shoppulse.git
cd shoppulse
```

---

### 2. Database setup

**Mac**
```bash
brew install postgresql@14
brew services start postgresql@14
createdb shoppulse
```

**Linux (Ubuntu/Debian)**
```bash
sudo apt install postgresql postgresql-contrib
sudo systemctl start postgresql
sudo -u postgres createdb shoppulse
```

**Windows**
Download and install PostgreSQL from https://postgresql.org/download/windows, then open pgAdmin or psql and run:
```sql
CREATE DATABASE shoppulse;
```

---

### 3. Backend

**Mac / Linux**
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

**Windows (Command Prompt)**
```cmd
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
```

**Windows (PowerShell)**
```powershell
cd backend
python -m venv venv
venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Now edit `backend/.env` and fill in your values:

```env
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/shoppulse
CHANNEL_STUB_URL=http://localhost:8001
CRM_CALLBACK_URL=http://localhost:8000
GROQ_API_KEY=your_groq_api_key_here
GROQ_WATCHING_KEY=your_groq_api_key_here   # can be the same key
```

Seed the database and start the server:

**Mac / Linux**
```bash
python -m app.core.seed
uvicorn app.main:app --reload --port 8000
```

**Windows**
```cmd
python -m app.core.seed
uvicorn app.main:app --reload --port 8000
```

Backend is now running at http://localhost:8000. Swagger docs at http://localhost:8000/docs.

---

### 4. Channel Stub

Open a new terminal window.

**Mac / Linux**
```bash
cd channel-stub
source ../backend/venv/bin/activate
uvicorn app.main:app --port 8001
```

**Windows (Command Prompt)**
```cmd
cd channel-stub
..\backend\venv\Scripts\activate
uvicorn app.main:app --port 8001
```

**Windows (PowerShell)**
```powershell
cd channel-stub
..\backend\venv\Scripts\Activate.ps1
uvicorn app.main:app --port 8001
```

Channel stub is now running at http://localhost:8001. It simulates WhatsApp/SMS with 82% delivery, 45% open, 35% purchase, 15% reply rates.

---

### 5. Frontend

Open another new terminal window.

```bash
cd frontend
npm install
cp .env.example .env        # Windows: copy .env.example .env
```

Edit `frontend/.env`:

```env
VITE_API_URL=http://localhost:8000
```

```bash
npm run dev
```

Frontend opens at http://localhost:5173.

---

### Verify everything is running

| Service | URL | Expected |
|---------|-----|----------|
| Frontend | http://localhost:5173 | Opportunity feed loads |
| Backend | http://localhost:8000/health | `{"status":"healthy"}` |
| Channel Stub | http://localhost:8001 | `{"service":"channel-stub"}` |

## Architecture

```
[React Frontend :5173]
        |
        | HTTP (axios)
        v
[FastAPI Backend :8000] ──POST /send──► [Channel Stub :8001]
        ^                                       |
        │                         async callbacks (delivery/reply)
        └────────POST /callbacks/───────────────┘

[PostgreSQL] ← SQLAlchemy ORM
[APScheduler] ← WatchingAgent (4 jobs, 60s interval, in-process)
[Groq API] ← OpenAI-compatible SDK (agent chat only)
```

## AI agent design

The agent uses a **ReAct loop** (Reason + Act) with 8 tools:

| Tool | Purpose |
|------|---------|
| `get_customers` | Fetch and filter customers by lifecycle, spend, inactivity |
| `calculate_revenue_at_risk` | Rupee value at stake for a segment |
| `get_campaign_history` | Past campaigns + learnings — always called first |
| `create_segment` | Build segment and return customer IDs |
| `create_campaign` | Create campaign + personalized messages in DB |
| `get_campaign_stats` | Live delivery/open/click/purchase rates |
| `get_customer_profile` | Single customer deep-dive |
| `get_channel_profile` | Best channel + time for a customer |

**Token safety:** Tool results truncated to 1500 chars. Conversation history trimmed to last 6 messages. All optional tool parameters typed as `["type", "null"]` to prevent Groq schema validation 400s. Agent runs in `run_in_executor` so it never blocks the FastAPI event loop.

**Quota isolation:** Two separate Groq API keys —
GROQ_API_KEY for agent chat, GROQ_WATCHING_KEY for
WatchingAgent jobs — so background scans never compete
with live conversations for the 8000 TPM limit.

## API token optimization

Groq's free tier has strict rate limits (8000 TPM, 30 RPM). Every design decision around AI usage was made to stay well within these limits without degrading the product experience.

### Pure SQL for opportunity scanning

The biggest token spend would have been the WatchingAgent scanning 500 customers every 60s using an LLM to identify opportunities. Instead, opportunity detection is done entirely in SQL:

- At-risk customers → `WHERE lifecycle_stage = 'at_risk'`
- Churned customers → `WHERE lifecycle_stage = 'churned'`
- Loyal primed for upsell → `WHERE lifecycle_stage = 'loyal' AND order_count >= 6`

Zero tokens spent per scan cycle. The opportunities page serves from an in-memory cache populated by these SQL queries, rebuilt every 60s.

### Two-key quota isolation

Background jobs (reply classifier, memory updater) use `GROQ_WATCHING_KEY`. Live agent conversations use `GROQ_API_KEY`. This prevents a burst of background classification from eating into the quota available for real-time user interactions.

### Conversation history trimming

Each agent chat call trims the conversation to the last 6 messages before sending to Groq. Older context is dropped — the structured system prompt and tool results carry enough state for the agent to stay coherent. This keeps input tokens per call bounded regardless of how long a conversation runs.

### Tool result truncation

Every tool result is truncated to 1500 characters before being appended to the ReAct loop context. A `get_customers` call returning 200 customers would otherwise balloon the prompt; truncation ensures the model gets the signal without the noise.

### Nullable tool parameters (schema correctness)

All optional tool parameters are typed as `["type", "null"]` in the JSON schema. Without this, Groq's schema validator rejects tool calls with HTTP 400 when the model passes `null` for an optional field — forcing a retry and doubling token spend. Correct schemas mean every tool call succeeds on the first attempt.

### Two-turn agent flow

The system prompt uses turn detection to enforce a strict two-turn flow:
- **Turn 1 (fresh request):** max 3 tool calls — `get_campaign_history`, one data fetch, then respond with a proposal. No campaign created yet.
- **Turn 2 (confirmation):** call `create_campaign` immediately, no re-analysis.

This caps every campaign creation at ~6 tool calls total across both turns, keeping RPM usage predictable.

### Lifecycle updates via callbacks (zero tokens)

Customer lifecycle stage (new → growing → loyal → at_risk → churned) and health scores update automatically when purchase callbacks arrive — pure Python logic based on `order_count` and `total_spend` thresholds. No LLM needed to decide lifecycle transitions.

## Scale tradeoffs

**Built for this scope:**
- FastAPI `BackgroundTasks` for message dispatch — zero infra overhead, fine for hundreds of customers
- 3s polling for live campaign stats instead of WebSockets — acceptable latency at demo scale
- In-process APScheduler — no separate worker process needed
- In-memory opportunity cache — shared dict, instant reads, rebuilt every 60s from SQL
- No auth — intentionally skipped, not in CRM demo scope

**Would change at scale:**
- Replace `BackgroundTasks` with Redis + Celery. Messages in flight are lost on restart; a durable queue makes dispatch retryable.
- Dedicated callback worker instead of direct DB writes per callback — at thousands of callbacks/sec, direct writes become a bottleneck.
- WebSockets instead of polling — true real-time, no wasted requests.
- PgBouncer + read replicas — separate analytics queries from write traffic.
- Stream AI agent responses via SSE — user sees tokens as they arrive instead of waiting for the full response.
- Multi-region deployment, CDN for frontend assets.

**Conscious cuts:**
- No user authentication or sessions
- No multi-tenant / multi-brand support
- No Email or RCS channels
- No mobile app
- No real messaging provider integration (Twilio, Meta)
- No WebSocket / SSE streaming

## Production roadmap (beyond assignment scope)

**Agent improvements**
- Stream agent responses via SSE — user sees tokens as they arrive instead of waiting 10s for the full ReAct loop to complete
- Agent memory across sessions — currently each conversation starts fresh; a vector store (pgvector) would let the agent remember past marketer preferences
- Fine-tune on campaign performance data — after 100+ campaigns, the model could learn Brew & Co.'s specific customer patterns instead of relying on generic priors
- Multi-agent orchestration — separate agents for segmentation, copywriting, and channel routing, coordinated by a planner agent

**Infrastructure**
- Redis + Celery for message dispatch — BackgroundTasks loses jobs on restart; a durable queue makes dispatch retryable with exponential backoff
- Dedicated callback worker — at thousands of callbacks/sec, direct DB writes per callback become a bottleneck; a queue + batch writer handles volume
- WebSockets for live stats — replace 5s polling with true push updates
- PgBouncer + read replicas — separate analytics queries from write traffic
- Multi-tenant architecture — currently single-brand; production needs brand isolation at the DB schema level

**Product features**
- A/B message testing — split segment into two arms, compare open rates, auto-pick winner after 2 hours
- Send-time optimization — per-customer ML model predicting best send window from historical open timestamps
- Suppression lists — customers who unsubscribed should never receive messages regardless of segment criteria
- Email and RCS channels — stub supports it architecturally, needs channel adapters and template rendering
- Campaign scheduling — send at a future time instead of immediately
- Real provider integration — Twilio for SMS, Meta Cloud API for WhatsApp, with webhook signature verification
- Role-based access — marketer vs admin vs read-only analyst permissions
- Audit log — every campaign action logged with who did what and when

**Observability**
- Structured logging with correlation IDs across backend + channel stub
- Prometheus metrics — agent latency, tool call frequency, callback processing time
- Alerting on callback failure rate spikes — if delivery rate drops below 60%, notify the team
- LLM observability (LangSmith or Langfuse) — trace every ReAct loop, see which tools were called, catch prompt regressions

## Preview deployments

Vercel preview builds run on sample data in the browser (`frontend/src/demo`), so they work without a backend and never send anything. Production builds do not include it. To try it locally:

```bash
cd frontend && VITE_DEMO=true npm run dev
```
