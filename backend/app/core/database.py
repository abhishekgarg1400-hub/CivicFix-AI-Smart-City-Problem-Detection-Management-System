from collections.abc import AsyncGenerator
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings


class Base(DeclarativeBase):
    """Declarative base for all ORM models."""


def create_engine_and_sessionmaker(
    database_url: str,
) -> tuple[AsyncEngine, async_sessionmaker[AsyncSession]]:
    """Create an async SQLAlchemy engine and sessionmaker for the given URL."""
    engine_kwargs: dict[str, Any] = {
        "echo": False,
        "pool_pre_ping": True,
    }
    if database_url.startswith("sqlite"):
        engine_kwargs.pop("pool_pre_ping", None)

    eng = create_async_engine(database_url, **engine_kwargs)
    maker = async_sessionmaker(bind=eng, class_=AsyncSession, expire_on_commit=False)
    return eng, maker


engine, async_session_maker = create_engine_and_sessionmaker(settings.database_url)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency that yields an async database session."""
    async with async_session_maker() as session:
        yield session


async def check_db_readiness(session: AsyncSession) -> dict[str, Any]:
    """Check database connectivity and PostGIS availability when running on PostgreSQL."""
    await session.execute(text("SELECT 1"))
    dialect = session.bind.dialect.name if session.bind is not None else "unknown"
    info: dict[str, Any] = {"connected": True, "dialect": dialect}
    if dialect == "postgresql":
        result = await session.execute(text("SELECT PostGIS_Version()"))
        info["postgis_version"] = result.scalar_one_or_none()
    return info

