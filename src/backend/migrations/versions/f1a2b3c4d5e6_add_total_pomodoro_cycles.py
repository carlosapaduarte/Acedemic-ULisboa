"""Add persisted Pomodoro cycle metric.

Revision ID: f1a2b3c4d5e6
Revises: d4a9f6b2c813
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f1a2b3c4d5e6"
down_revision: Union[str, Sequence[str], None] = "d4a9f6b2c813"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "user_metrics",
        sa.Column("total_pomodoro_cycles", sa.Integer(), nullable=False, server_default="0"),
    )
    op.alter_column("user_metrics", "total_pomodoro_cycles", server_default=None)


def downgrade() -> None:
    op.drop_column("user_metrics", "total_pomodoro_cycles")
