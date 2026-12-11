# CivicFix AI — System Architecture

## 1. Overview

**CivicFix AI** is a full-stack smart-city civic issue detection, triage, geospatial deduplication, and field-dispatch platform built with **React**, **FastAPI**, **PostgreSQL + PostGIS**, and **YOLO**.

### Core End-to-End Workflow
```mermaid
sequenceDiagram
    autonumber
    actor Citizen
    participant Web as React Frontend
    participant API as FastAPI Backend
    participant AI as YOLO + Severity + Dedup Engine
    participant DB as PostgreSQL + PostGIS
    actor Admin
    actor Worker as Field Worker

    Citizen->>Web: Upload issue photo + GPS location + description
    Web->>API: POST /api/v1/issues (multipart/form-data)
    API->>AI: Run YOLO object/defect detection
    AI-->>API: Predicted category, bounding boxes, confidence
    API->>DB: Query PostGIS ST_DWithin(location, 50m) for open issues
    DB-->>API: Candidate nearby issues
    API->>AI: Compute severity score (0-100) + duplicate match
    API->>DB: Persist Issue (POINT 4326), Media, StatusHistory, Notification
    API-->>Web: Return created issue with AI diagnosis & priority
    Admin->>Web: Review map & triage queue
    Admin->>API: POST /api/v1/assignments (assign field worker)
    API->>DB: Update status -> assigned, notify Citizen & Worker
    Worker->>Web: Accept task -> In Progress -> Upload resolution photo
    Worker->>API: PATCH /api/v1/assignments/{id}/resolve
    API->>DB: Update status -> resolved, notify Citizen
```

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend (React + TypeScript + Vite)"]
        UI["Role Portals: Citizen / Admin / Field Worker"]
        Map["Leaflet Geospatial Map"]
        State["Auth Context + TanStack Query"]
    end

    subgraph Backend["Backend (FastAPI + Python)"]
        Auth["Auth & RBAC (JWT + bcrypt)"]
        Routes["REST API v1 (/auth, /issues, /assignments, /analytics, /notifications)"]
        Services["Domain Services (Issue, Assignment, Notification, Storage)"]
        AIEngine["AI Pipeline (YOLO Detector, Severity Scorer, Duplicate Checker)"]
    end

    subgraph Data["Persistence & Storage"]
        PG["PostgreSQL 16 + PostGIS 3.4"]
        Media["Local / S3-compatible Media Storage"]
    end

    UI --> State --> Routes
    Map --> Routes
    Routes --> Auth
    Routes --> Services
    Services --> AIEngine
    Services --> PG
    Services --> Media
```

---

## 3. Database Schema (PostgreSQL + PostGIS)

All geospatial coordinates are stored in **WGS 84 (`SRID 4326`)** using PostGIS `Geography(Point, 4326)` with a **GIST spatial index** for accurate meter-based distance queries (`ST_DWithin`, `ST_Distance`).

```mermaid
erDiagram
    USERS ||--o{ ISSUES : reports
    USERS ||--o{ ASSIGNMENTS : assigned_to
    USERS ||--o{ ASSIGNMENTS : assigned_by
    USERS ||--o{ NOTIFICATIONS : receives
    ISSUES ||--o{ ISSUE_MEDIA : has
    ISSUES ||--o{ ASSIGNMENTS : tracked_by
    ISSUES ||--o{ ISSUE_STATUS_HISTORY : audits
    ISSUES ||--o{ ISSUES : duplicate_of

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string full_name
        enum role "citizen | admin | field_worker"
        string phone
        boolean is_active
        timestamp created_at
    }

    ISSUES {
        uuid id PK
        uuid reporter_id FK
        uuid duplicate_of_id FK "nullable"
        string title
        text description
        enum category "pothole | garbage_dump | broken_streetlight | water_leak | damaged_sign | drainage_blockage | other"
        enum status "reported | triaged | duplicate | assigned | in_progress | resolved | rejected"
        enum priority "low | medium | high | critical"
        float severity_score "0.0 - 100.0"
        float ai_confidence "0.0 - 1.0"
        jsonb ai_detections "boxes, labels, model_version"
        geography location "POINT(lon lat), SRID 4326"
        string address
        string ward
        string image_phash
        timestamp created_at
        timestamp updated_at
        timestamp resolved_at
    }

    ISSUE_MEDIA {
        uuid id PK
        uuid issue_id FK
        enum media_type "report_original | ai_annotated | resolution_proof"
        string file_path
        string mime_type
        int file_size_bytes
        timestamp created_at
    }

    ASSIGNMENTS {
        uuid id PK
        uuid issue_id FK
        uuid worker_id FK
        uuid assigned_by_id FK
        text notes
        text resolution_notes
        timestamp assigned_at
        timestamp started_at
        timestamp completed_at
    }

    ISSUE_STATUS_HISTORY {
        uuid id PK
        uuid issue_id FK
        uuid changed_by_id FK
        enum from_status
        enum to_status
        text comment
        timestamp created_at
    }

    NOTIFICATIONS {
        uuid id PK
        uuid user_id FK
        uuid issue_id FK
        string title
        text message
        boolean is_read
        timestamp created_at
    }
```

---

## 4. Role-Based Access Control (RBAC)

| Capability | Citizen | Field Worker | Admin |
| :--- | :---: | :---: | :---: |
| Register / Login / Profile | ✅ | ✅ | ✅ |
| Report issue + upload image | ✅ | ✅ | ✅ |
| View own reported issues & notifications | ✅ | ✅ | ✅ |
| View city-wide issues & map | ✅ (public summary) | ✅ (assigned + area) | ✅ (full) |
| Triage / change priority / mark duplicate | ❌ | ❌ | ✅ |
| Assign / reassign field worker | ❌ | ❌ | ✅ |
| Update assignment (`in_progress` / `resolved`) + upload proof | ❌ | ✅ (own tasks) | ✅ |
| View analytics & SLA metrics | ❌ | ❌ | ✅ |

---

## 5. AI Pipeline Design

1. **Detection (`app/ai/detector.py`)**:
   - Loads Ultralytics YOLO weights (`MODEL_PATH`, configurable between a custom civic-defect checkpoint and fallback pre-trained weights + domain mapping).
   - Outputs normalized bounding boxes, raw labels, mapped civic categories, confidence scores, and generates an annotated preview image.
2. **Severity Scoring (`app/ai/severity.py`)**:
   - Deterministic weighted score `0–100` combining:
     - Category base hazard weight (e.g., `water_leak` / `pothole` / `broken_streetlight`)
     - Detection confidence
     - Relative bounding-box coverage area (larger obstruction = higher severity)
     - Duplicate cluster boost (multiple citizen reports in the same spot increase priority)
   - Maps score to `low` (<35), `medium` (35–64), `high` (65–84), `critical` (85–100).
3. **Geospatial + Visual Duplicate Detection (`app/ai/duplicate.py`)**:
   - Queries PostgreSQL/PostGIS with `ST_DWithin(location, target_point, 50)` (50-meter radius) for active issues of the same category.
   - Compares image perceptual hash (dHash/pHash Hamming distance) to rank likely duplicates and optionally link `duplicate_of_id`.

---

## 6. API Surface (`/api/v1`)

- `GET /health` — Service & DB/PostGIS readiness check
- `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `GET /auth/me`
- `POST /issues` — Multipart report creation (photo + lat/lon + metadata -> AI pipeline)
- `GET /issues` — Paginated, filterable list (`status`, `category`, `priority`, `lat/lon/radius_m`, `mine`)
- `GET /issues/{id}` — Full issue details, media, timeline, AI detections
- `PATCH /issues/{id}/triage` — Admin priority/category/duplicate update
- `POST /assignments` — Admin assigns a field worker
- `GET /assignments/mine` — Field worker's active queue
- `PATCH /assignments/{id}/status` — Worker transitions to `in_progress` or `resolved` (with resolution proof photo)
- `GET /analytics/summary` — Admin dashboard KPIs (counts by status, category, priority, avg resolution time, hotspots)
- `GET /notifications`, `PATCH /notifications/{id}/read`
- `POST /ai/analyze-preview` — Stateless preview endpoint for instant UI detection feedback

---

## 7. Repository Layout

```text
civicfix-ai/
├── backend/
│   ├── alembic.ini
│   ├── pyproject.toml
│   ├── Dockerfile
│   ├── app/
│   │   ├── main.py
│   │   ├── core/          # config, database, security, logging
│   │   ├── models/        # SQLAlchemy + GeoAlchemy2 ORM models
│   │   ├── schemas/       # Pydantic v2 schemas
│   │   ├── api/v1/        # FastAPI routers & dependencies
│   │   ├── services/      # Business logic & notifications
│   │   ├── ai/            # YOLO detector, severity scorer, dedup
│   │   └── migrations/    # Alembic migrations
│   └── tests/             # pytest + httpx test suite
├── frontend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── index.html
│   ├── Dockerfile
│   └── src/
│       ├── api/           # Typed API client & endpoints
│       ├── components/    # Shared UI, map, badges, upload widgets
│       ├── context/       # Auth & notification providers
│       ├── hooks/         # Custom React hooks
│       ├── pages/         # Citizen, Admin, Field Worker views
│       └── types/         # TypeScript interfaces
├── docs/
│   └── ARCHITECTURE.md
├── docker-compose.yml
├── .env.example
├── .gitignore
└── README.md
```

