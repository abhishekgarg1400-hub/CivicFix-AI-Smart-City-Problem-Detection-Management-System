import io
from collections.abc import AsyncGenerator
from pathlib import Path

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings
from app.core.database import Base, get_db
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.enums import UserRole
from app.models.user import User


def make_test_png_bytes(
    color: tuple[int, int, int] = (200, 50, 50), size: tuple[int, int] = (64, 64)
) -> bytes:
    """Generate a valid in-memory PNG image for upload tests."""
    img = Image.new("RGB", size, color=color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest_asyncio.fixture
async def db_session(tmp_path: Path) -> AsyncGenerator[AsyncSession, None]:
    db_file = tmp_path / "test_civicfix.db"
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_file}", echo=False)
    session_maker = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with session_maker() as session:
        yield session

    await engine.dispose()


@pytest_asyncio.fixture
async def client(
    db_session: AsyncSession, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> AsyncGenerator[AsyncClient, None]:
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(settings, "upload_dir", str(upload_dir))

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as async_client:
        yield async_client
    app.dependency_overrides.clear()


@pytest_asyncio.fixture
async def seed_users(db_session: AsyncSession) -> dict[str, tuple[User, dict[str, str]]]:
    """Create citizen, admin, and two field_worker users with Bearer auth headers."""
    users_spec = [
        ("citizen", "citizen@example.com", "Citizen One", UserRole.CITIZEN),
        ("admin", "admin@example.com", "City Admin", UserRole.ADMIN),
        ("worker1", "worker1@example.com", "Worker Alpha", UserRole.FIELD_WORKER),
        ("worker2", "worker2@example.com", "Worker Beta", UserRole.FIELD_WORKER),
    ]
    created: dict[str, tuple[User, dict[str, str]]] = {}
    for key, email, full_name, role in users_spec:
        user = User(
            email=email,
            password_hash=hash_password("StrongPass123!"),
            full_name=full_name,
            role=role,
        )
        db_session.add(user)
        await db_session.flush()
        token = create_access_token(str(user.id), user.role.value)
        created[key] = (user, {"Authorization": f"Bearer {token}"})

    await db_session.commit()
    return created

