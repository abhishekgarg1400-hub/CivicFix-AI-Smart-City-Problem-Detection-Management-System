# CivicFix AI – Smart City Problem Detection & Management System

Full-stack AI-powered civic infrastructure reporting, triage, geospatial deduplication, and field-dispatch platform built with **React**, **FastAPI**, **PostgreSQL + PostGIS**, and **YOLO**.

## Core Capabilities
- **Citizen Reporting Portal**: Upload issue photos with GPS/map coordinates, preview live YOLO + OpenCV detections and severity scoring, and track resolution notifications.
- **AI Triage Pipeline**: Ultralytics YOLOv8 + OpenCV surface-anomaly detection, explainable 0–100 severity scoring (`low` / `medium` / `high` / `critical`), annotated bounding-box PNG generation, and PostGIS `ST_DWithin` + `imagehash` pHash duplicate detection.
- **Admin Command Center**: Live Leaflet map, KPI analytics, category/priority breakdown, triage controls, worker provisioning, and one-click field crew dispatch.
- **Field Worker Workflow**: Task queue with photo & location details, status progression (`assigned` → `in_progress` → `resolved`), and resolution proof photo upload.

## Architecture & Documentation
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System architecture diagram, PostGIS ER schema, RBAC matrix, AI pipeline design, and REST API contract.

---

## Quick Start (Docker Compose — Recommended for Production)

1. Copy environment variables (optional; defaults are preconfigured for local Docker Compose, override `SECRET_KEY` for production):
   ```bash
   cp .env.example .env
   ```
2. Build and start **PostgreSQL + PostGIS**, **FastAPI + YOLO**, and **React + Nginx**:
   ```bash
   docker compose up --build
   ```
3. Access the application:
   - Frontend UI: `http://localhost:5173`
   - Backend API & Swagger Docs: `http://localhost:8000/docs`
   - Health Check: `http://localhost:8000/api/v1/health`

The backend container automatically runs `alembic upgrade head` on startup against `postgis/postgis:16-3.4`.

---

## Local Development Setup (Without Docker)

### 1. Backend (FastAPI + uv)
```powershell
cd backend
uv venv --python 3.12 .venv
uv pip install -e ".[dev,ai]"
```

Run migrations (when using PostgreSQL + PostGIS) and seed demo accounts:
```powershell
# PostgreSQL + PostGIS:
.venv\Scripts\alembic.exe upgrade head

# Or quick local SQLite dev database:
$env:DATABASE_URL="sqlite+aiosqlite:///./civicfix_dev.db"
.venv\Scripts\python.exe -m app.seed
.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### 2. Frontend (React + TypeScript + Vite)
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` (Vite proxies `/api` and `/uploads` to `http://localhost:8000`).

---

## Seeded Demo Accounts (`app.seed`)
| Role | Email | Password |
| :--- | :--- | :--- |
| Citizen | `citizen@civicfix.dev` | `Citizen123!` |
| Admin | `admin@civicfix.dev` | `Admin123!` |
| Field Worker | `worker1@civicfix.dev` | `Worker123!` |
| Field Worker | `worker2@civicfix.dev` | `Worker123!` |

---

## Testing & Quality Checks
```powershell
# Backend tests + linter
cd backend
.venv\Scripts\pytest.exe -v
.venv\Scripts\ruff.exe check .

# Frontend TypeScript check + production bundle
cd ../frontend
npm run build
```

## Security & Secrets Hygiene
- Never commit `.env`, database credentials, or JWT signing keys.
- `.gitignore` excludes `.env`, `backend/uploads/`, virtual environments, `node_modules/`, and `*.pt` model weight files.
