"""Allow tasks without a priority.

Revision ID: b2c3d4e5f6a7
Revises: a8c9d0e1f2b3
"""
from alembic import op
import sqlalchemy as sa

revision = "b2c3d4e5f6a7"
down_revision = "a8c9d0e1f2b3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("st_task", "priority", existing_type=sa.String(), nullable=True)


def downgrade() -> None:
    op.alter_column("st_task", "priority", existing_type=sa.String(), nullable=False)
