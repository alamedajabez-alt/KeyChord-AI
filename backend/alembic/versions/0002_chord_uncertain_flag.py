
"""detected_chords.uncertain: the decoder's "check this chord" flag

Revision ID: 0002
Revises: 0001
"""
import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # batch_alter_table = a plain ALTER TABLE on PostgreSQL; it also lets the SQLite-based migration test run this
    with op.batch_alter_table("detected_chords") as batch:
        batch.add_column(sa.Column("uncertain", sa.Boolean, nullable=False, server_default=sa.false()))


def downgrade() -> None:
    with op.batch_alter_table("detected_chords") as batch:
        batch.drop_column("uncertain")

