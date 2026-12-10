
"""Opt-in checks that need a real PostgreSQL (see README). Everything runs inside a throwaway schema."""
import importlib.util
import os
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session

from app.db.base import Base
from app.models import Analysis, Song, User
from app.worker import queue

URL = os.environ.get("KEYCHORD_TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="set KEYCHORD_TEST_DATABASE_URL to run PostgreSQL-only tests")

MIGRATIONS = sorted((Path(__file__).resolve().parents[1] / "alembic" / "versions").glob("[0-9]*.py"))


@pytest.fixture
def schema_engine():
    schema = f"kc_test_{uuid.uuid4().hex[:8]}"
    admin = create_engine(URL)
    with admin.begin() as conn:
        conn.execute(text(f'CREATE SCHEMA "{schema}"'))
    engine = create_engine(URL, connect_args={"options": f"-csearch_path={schema}"})
    yield engine
    engine.dispose()
    with admin.begin() as conn:
        conn.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
    admin.dispose()


def test_two_workers_never_claim_the_same_job(schema_engine):
    Base.metadata.create_all(schema_engine)
    base = datetime(2026, 1, 1, tzinfo=timezone.utc)
    with Session(schema_engine) as db:
        user = User(id=uuid.uuid4(), name="u", email="u@example.com", password_hash="!")
        song = Song(id=uuid.uuid4(), user_id=user.id, original_filename="a.wav", storage_path="songs/a/original.wav",
                    duration=1.0, audio_format="wav", size_bytes=10)
        db.add_all([user, song])
        db.flush()
        for i in range(2):
            db.add(Analysis(id=uuid.uuid4(), song_id=song.id, status="queued", params={}, created_at=base + timedelta(seconds=i)))
        db.commit()

    first_worker, second_worker = Session(schema_engine), Session(schema_engine)
    try:
        # Worker 1 has locked the oldest queued row and has not committed yet...
        locked = first_worker.scalars(
            select(Analysis).where(Analysis.status == "queued").order_by(Analysis.created_at, Analysis.id).limit(1).with_for_update(skip_locked=True)
        ).first()
        # ...so worker 2 must skip it and take the other one.
        claim = queue.claim_next(second_worker)
        assert claim is not None and claim.id != locked.id
    finally:
        first_worker.rollback()
        first_worker.close()
        second_worker.close()


def test_migration_matches_the_models(schema_engine):
    with schema_engine.begin() as conn:
        ctx = MigrationContext.configure(conn)
        with Operations.context(ctx):
            for path in MIGRATIONS:  # every revision, oldest first
                spec = importlib.util.spec_from_file_location(f"migration_{path.stem}", path)
                migration = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(migration)
                migration.upgrade()
        assert compare_metadata(ctx, Base.metadata) == []

