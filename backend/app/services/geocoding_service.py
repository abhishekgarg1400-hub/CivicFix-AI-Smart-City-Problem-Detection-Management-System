from dataclasses import dataclass
from typing import Any

import httpx

NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"
NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"
PHOTON_SEARCH_URL = "https://photon.komoot.io/api/"
HEADERS = {"User-Agent": "CivicFix-AI/0.1 (Smart City Issue Platform)"}


@dataclass(frozen=True)
class PlaceSearchResult:
    display_name: str
    short_name: str
    area: str | None
    city: str | None
    latitude: float
    longitude: float
    source: str


@dataclass(frozen=True)
class ReverseGeocodeResult:
    display_name: str
    address: str
    ward: str | None


def _format_nominatim_short(item: dict[str, Any]) -> tuple[str, str | None, str | None]:
    addr = item.get("address") or {}
    road = addr.get("road") or addr.get("pedestrian") or addr.get("residential")
    suburb = (
        addr.get("suburb")
        or addr.get("neighbourhood")
        or addr.get("quarter")
        or addr.get("city_district")
    )
    city = addr.get("city") or addr.get("town") or addr.get("village") or addr.get("state_district")
    parts = [p for p in (road, suburb, city) if p]
    short = ", ".join(parts) if parts else str(item.get("display_name", "")).split(",")[0]
    return short, suburb, city


async def _query_nominatim(
    client: httpx.AsyncClient, query: str, limit: int
) -> list[PlaceSearchResult]:
    try:
        resp = await client.get(
            NOMINATIM_SEARCH_URL,
            params={"q": query, "format": "json", "limit": limit, "addressdetails": 1},
            headers=HEADERS,
        )
        if resp.status_code != 200:
            return []
        rows = resp.json()
    except Exception:
        return []

    results: list[PlaceSearchResult] = []
    for row in rows:
        try:
            lat = float(row["lat"])
            lon = float(row["lon"])
        except (KeyError, ValueError, TypeError):
            continue
        short, area, city = _format_nominatim_short(row)
        results.append(
            PlaceSearchResult(
                display_name=str(row.get("display_name", short)),
                short_name=short,
                area=area,
                city=city,
                latitude=round(lat, 6),
                longitude=round(lon, 6),
                source="nominatim",
            )
        )
    return results


async def _query_photon(
    client: httpx.AsyncClient, query: str, limit: int
) -> list[PlaceSearchResult]:
    try:
        resp = await client.get(
            PHOTON_SEARCH_URL,
            params={"q": query, "limit": limit},
            headers=HEADERS,
        )
        if resp.status_code != 200:
            return []
        features = resp.json().get("features", [])
    except Exception:
        return []

    results: list[PlaceSearchResult] = []
    for feat in features:
        coords = feat.get("geometry", {}).get("coordinates") or []
        if len(coords) < 2:
            continue
        props = feat.get("properties") or {}
        name = props.get("name")
        street = props.get("street")
        district = props.get("district") or props.get("locality")
        city = props.get("city") or props.get("county")
        state = props.get("state")
        parts = [p for p in (name or street, district, city, state) if p]
        if not parts:
            continue
        short = ", ".join([p for p in (name or street, district, city) if p][:3])
        results.append(
            PlaceSearchResult(
                display_name=", ".join(parts),
                short_name=short,
                area=district,
                city=city,
                latitude=round(float(coords[1]), 6),
                longitude=round(float(coords[0]), 6),
                source="photon",
            )
        )
    return results


async def search_places(query: str, limit: int = 6) -> list[PlaceSearchResult]:
    """Search real places/streets via Nominatim + Photon with multi-token tail fallback."""
    cleaned = query.strip()
    if len(cleaned) < 2:
        return []

    async with httpx.AsyncClient(timeout=6.0) as client:
        nominatim_hits = await _query_nominatim(client, cleaned, limit)
        photon_hits = await _query_photon(client, cleaned, limit)

        # If exact street+colony string missed Nominatim, try trailing neighborhood+city words
        fallback_hits: list[PlaceSearchResult] = []
        words = cleaned.replace(",", " ").split()
        if not nominatim_hits and len(words) >= 3:
            tail_query = " ".join(words[-3:])
            fallback_hits = await _query_nominatim(client, tail_query, limit)

    combined = nominatim_hits + fallback_hits + photon_hits
    deduped: list[PlaceSearchResult] = []
    seen_buckets: set[tuple[int, int]] = set()
    for item in combined:
        bucket = (round(item.latitude * 500), round(item.longitude * 500))
        if bucket in seen_buckets:
            continue
        seen_buckets.add(bucket)
        deduped.append(item)
        if len(deduped) >= limit:
            break
    return deduped


async def reverse_geocode(latitude: float, longitude: float) -> ReverseGeocodeResult | None:
    """Resolve coordinates into a readable street/neighborhood address via Nominatim."""
    async with httpx.AsyncClient(timeout=6.0) as client:
        try:
            resp = await client.get(
                NOMINATIM_REVERSE_URL,
                params={"lat": latitude, "lon": longitude, "format": "json", "addressdetails": 1},
                headers=HEADERS,
            )
            if resp.status_code != 200:
                return None
            data = resp.json()
        except Exception:
            return None

    short, area, _ = _format_nominatim_short(data)
    display_name = str(data.get("display_name") or short)
    return ReverseGeocodeResult(
        display_name=display_name,
        address=short,
        ward=area,
    )

