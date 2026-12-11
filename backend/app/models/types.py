from typing import Any

from geoalchemy2 import Geography
from sqlalchemy import Text, TypeDecorator
from sqlalchemy.engine import Dialect


class PointGeography(TypeDecorator[str]):
    """Dialect-aware POINT(lon lat) geography column.

    Uses PostGIS ``Geography(POINT, 4326)`` on PostgreSQL and stores WKT ``POINT(lon lat)``
    as ``TEXT`` on SQLite so unit/integration tests can run cleanly without PostGIS.
    """

    impl = Text
    cache_ok = True
    spatial_index = False

    def load_dialect_impl(self, dialect: Dialect) -> Any:
        if dialect.name == "postgresql":
            return dialect.type_descriptor(
                Geography(geometry_type="POINT", srid=4326, spatial_index=False)
            )
        return dialect.type_descriptor(Text())

    def process_bind_param(self, value: str | None, dialect: Dialect) -> str | None:
        if value is None:
            return None
        if dialect.name == "postgresql" and not value.upper().startswith("SRID="):
            return f"SRID=4326;{value}"
        return value

    def process_result_value(self, value: Any, dialect: Dialect) -> str | None:
        if value is None:
            return None
        return str(value)


def make_point_wkt(longitude: float, latitude: float) -> str:
    """Format lon/lat coordinates as WKT POINT(lon lat)."""
    return f"POINT({longitude:.6f} {latitude:.6f})"

