import math
from typing import Any

from sqlalchemy import Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.enums import IssueCategory, IssueStatus
from app.models.issue import Issue

EARTH_RADIUS_METERS = 6_371_000.0


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in meters between two WGS84 points."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_METERS * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def apply_radius_filter(
    stmt: Select[Any],
    dialect_name: str,
    latitude: float,
    longitude: float,
    radius_meters: float,
) -> Select[Any]:
    """Apply a geospatial radius filter (PostGIS ST_DWithin on Postgres, bbox on SQLite)."""
    if dialect_name == "postgresql":
        target = func.ST_GeogFromText(f"SRID=4326;POINT({longitude:.6f} {latitude:.6f})")
        return stmt.where(func.ST_DWithin(Issue.location, target, radius_meters))

    lat_delta = radius_meters / 111_320.0
    cos_lat = max(math.cos(math.radians(latitude)), 0.01)
    lon_delta = radius_meters / (111_320.0 * cos_lat)
    return stmt.where(
        Issue.latitude.between(latitude - lat_delta, latitude + lat_delta),
        Issue.longitude.between(longitude - lon_delta, longitude + lon_delta),
    )


async def find_nearby_open_issues(
    db: AsyncSession,
    latitude: float,
    longitude: float,
    radius_meters: float,
    category: IssueCategory | None = None,
) -> list[Issue]:
    """Find active (non-resolved, non-rejected, non-duplicate) issues within radius_meters."""
    closed_statuses = [IssueStatus.RESOLVED, IssueStatus.REJECTED, IssueStatus.DUPLICATE]
    stmt = select(Issue).where(Issue.status.notin_(closed_statuses))
    if category is not None:
        stmt = stmt.where(Issue.category == category)

    dialect_name = db.bind.dialect.name if db.bind is not None else "sqlite"
    stmt = apply_radius_filter(stmt, dialect_name, latitude, longitude, radius_meters)
    result = await db.execute(stmt.order_by(Issue.created_at.asc()))
    candidates = list(result.scalars().all())

    if dialect_name != "postgresql":
        candidates = [
            issue
            for issue in candidates
            if haversine_meters(latitude, longitude, issue.latitude, issue.longitude)
            <= radius_meters
        ]
    return candidates

