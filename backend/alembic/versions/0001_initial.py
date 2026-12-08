"""Initial habit, entry, and setting tables."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001_initial"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "habit",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("polarity", sa.String(), nullable=False),
        sa.Column("mode", sa.String(), nullable=False),
        sa.Column("target", sa.Integer(), nullable=True),
        sa.Column("unit_label", sa.String(), nullable=True),
        sa.Column("color", sa.String(), nullable=True),
        sa.Column("icon", sa.String(), nullable=True),
        sa.Column("tracking_start", sa.Date(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("archived_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint(
            "polarity IN ('positive', 'negative')",
            name="ck_habit_polarity",
        ),
        sa.CheckConstraint("mode IN ('once', 'multiple')", name="ck_habit_mode"),
    )
    op.create_table(
        "entry",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("habit_id", sa.Integer(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(), nullable=False),
        sa.Column("local_date", sa.Date(), nullable=False),
        sa.Column("local_minute", sa.Integer(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["habit_id"], ["habit.id"], ondelete="CASCADE"),
        sa.CheckConstraint("quantity >= 1", name="ck_entry_quantity"),
        sa.CheckConstraint(
            "local_minute >= 0 AND local_minute <= 1439",
            name="ck_entry_minute",
        ),
    )
    op.create_index("ix_entry_habit_local_date", "entry", ["habit_id", "local_date"])
    op.create_index("ix_entry_habit_occurred_at", "entry", ["habit_id", "occurred_at"])
    op.create_index("ix_entry_habit_local_minute", "entry", ["habit_id", "local_minute"])
    op.create_table(
        "setting",
        sa.Column("key", sa.String(), primary_key=True),
        sa.Column("value", sa.String(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("setting")
    op.drop_index("ix_entry_habit_local_minute", table_name="entry")
    op.drop_index("ix_entry_habit_occurred_at", table_name="entry")
    op.drop_index("ix_entry_habit_local_date", table_name="entry")
    op.drop_table("entry")
    op.drop_table("habit")
