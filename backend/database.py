from pathlib import Path

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from backend.models import Base

BACKEND_DIR = Path(__file__).resolve().parent
DB_PATH = BACKEND_DIR / "koordinasyon.db"
DATABASE_URL = f"sqlite+aiosqlite:///{DB_PATH.as_posix()}"

engine = create_async_engine(DATABASE_URL, echo=False)
AsyncSessionLocal = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
    autocommit=False,
)


def _migrate_sqlite_sync(connection) -> None:
    rows = connection.execute(text("PRAGMA table_info(nodes)")).fetchall()
    cols = {r[1] for r in rows}
    if "is_team" not in cols:
        connection.execute(text("ALTER TABLE nodes ADD COLUMN is_team BOOLEAN NOT NULL DEFAULT 0"))
    rows_m = connection.execute(text("PRAGMA table_info(messages)")).fetchall()
    cols_m = {r[1] for r in rows_m}
    if "status" not in cols_m:
        connection.execute(
            text("ALTER TABLE messages ADD COLUMN status VARCHAR(16) NOT NULL DEFAULT 'sent'")
        )


async def init_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with engine.begin() as conn:
        await conn.run_sync(_migrate_sqlite_sync)


async def dispose_engine() -> None:
    await engine.dispose()
