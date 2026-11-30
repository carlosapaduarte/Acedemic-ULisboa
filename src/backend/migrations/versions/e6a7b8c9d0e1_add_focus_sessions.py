"""Store idempotent Pomodoro focus sessions without altering legacy totals."""
from alembic import op
import sqlalchemy as sa

revision = "e6a7b8c9d0e1"
down_revision = "f1a2b3c4d5e6"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "focus_session",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("user.id"), primary_key=True),
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("ended_at", sa.Float(), nullable=False),
        sa.Column("planned_seconds", sa.Integer(), nullable=False),
        sa.Column("completed", sa.Boolean(), nullable=False),
        sa.Column("intervals", sa.JSON(), nullable=False),
        sa.Column("task_ids", sa.JSON(), nullable=False),
    )


def downgrade():
    op.drop_table("focus_session")
