from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from app.api.deps import get_current_user
from app.models.user import User
from app.services.geocoding_service import reverse_geocode, search_places

router = APIRouter(prefix="/geo", tags=["Geocoding"])


class PlaceSearchItem(BaseModel):
    display_name: str
    short_name: str
    area: str | None
    city: str | None
    latitude: float
    longitude: float
    source: str


class ReverseGeocodeItem(BaseModel):
    display_name: str
    address: str
    ward: str | None


@router.get("/search", response_model=list[PlaceSearchItem])
async def geo_search(
    q: str = Query(..., min_length=2, max_length=200),
    limit: int = Query(default=6, ge=1, le=10),
    _: User = Depends(get_current_user),
) -> list[PlaceSearchItem]:
    """Search real streets, neighborhoods, and cities via OpenStreetMap."""
    results = await search_places(q, limit=limit)
    return [
        PlaceSearchItem(
            display_name=r.display_name,
            short_name=r.short_name,
            area=r.area,
            city=r.city,
            latitude=r.latitude,
            longitude=r.longitude,
            source=r.source,
        )
        for r in results
    ]


@router.get("/reverse", response_model=ReverseGeocodeItem | None)
async def geo_reverse(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lon: float = Query(..., ge=-180.0, le=180.0),
    _: User = Depends(get_current_user),
) -> ReverseGeocodeItem | None:
    """Reverse-geocode coordinates into a readable street/neighborhood label."""
    res = await reverse_geocode(lat, lon)
    if res is None:
        return None
    return ReverseGeocodeItem(
        display_name=res.display_name,
        address=res.address,
        ward=res.ward,
    )

