
"""Migration 0002 (detected_chords.uncertain) on SQLite, plus the SQL it emits for PostgreSQL."""
import importlib.util
from pathlib import Path

import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

VERSIONS = Path(__file__).resolve().parents[1] / "alembic" / "versions"


def load(name):
    spec = importlib.util.spec_from_file_location(name, next(VERSIONS.glob(f"{name}_*.py")))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_revisions_form_one_unbroken_chain():
    revs = {m.revision: m.down_revision for m in (load("0001"), load("0002"), load("0003"))}
    assert revs == {"0001": None, "0002": "0001", "0003": "0002"}


def test_0003_adds_only_the_sessions_table_and_leaves_existing_data_alone():
    m = load("0003")
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(sa.text("CREATE TABLE users (id CHAR(32) PRIMARY KEY, email TEXT)"))
        conn.execute(sa.text("INSERT INTO users VALUES ('a', 'old@example.com')"))   # a row from before the migration
        with Operations.context(MigrationContext.configure(conn)):
            m.upgrade()
        cols = {c["name"] for c in sa.inspect(conn).get_columns("auth_sessions")}
        assert cols == {"id", "user_id", "token_hash", "created_at", "expires_at"}
        assert conn.execute(sa.text("SELECT email FROM users")).scalar() == "old@example.com"
        with Operations.context(MigrationContext.configure(conn)):
            m.downgrade()
        assert "auth_sessions" not in sa.inspect(conn).get_table_names()
        assert conn.execute(sa.text("SELECT count(*) FROM users")).scalar() == 1


def test_0002_adds_a_false_by_default_column_and_removes_it_again():
    m = load("0002")
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(sa.text("CREATE TABLE detected_chords (id INTEGER PRIMARY KEY, chord_name TEXT)"))
        conn.execute(sa.text("INSERT INTO detected_chords (chord_name) VALUES ('C')"))   # a row from before the migration
        with Operations.context(MigrationContext.configure(conn)):
            m.upgrade()
        assert [c["name"] for c in sa.inspect(conn).get_columns("detected_chords")] == ["id", "chord_name", "uncertain"]
        assert conn.execute(sa.text("SELECT uncertain FROM detected_chords")).scalar() in (0, False)  # old rows: not flagged
        conn.execute(sa.text("INSERT INTO detected_chords (chord_name) VALUES ('G')"))
        with Operations.context(MigrationContext.configure(conn)):
            m.downgrade()
        assert [c["name"] for c in sa.inspect(conn).get_columns("detected_chords")] == ["id", "chord_name"]


def test_0002_emits_a_plain_alter_table_for_postgresql():
    m = load("0002")
    statements = []
    ctx = MigrationContext.configure(dialect_name="postgresql", opts={"as_sql": True, "output_buffer": None})
    ctx.impl.output_buffer = type("B", (), {"write": lambda self, s: statements.append(s), "flush": lambda self: None})()
    with Operations.context(ctx):
        m.upgrade()
    sql = " ".join(statements)
    assert "ALTER TABLE detected_chords ADD COLUMN uncertain BOOLEAN DEFAULT false NOT NULL" in sql

