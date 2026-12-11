from fastapi import APIRouter

from app.api.v1 import ai, analytics, assignments, auth, geo, health, issues, notifications

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(issues.router)
api_router.include_router(assignments.router)
api_router.include_router(notifications.router)
api_router.include_router(analytics.router)
api_router.include_router(ai.router)
api_router.include_router(geo.router)
