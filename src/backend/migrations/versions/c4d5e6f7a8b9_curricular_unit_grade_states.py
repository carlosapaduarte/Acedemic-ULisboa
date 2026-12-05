"""Persist grade states and the user's academic period."""
from alembic import op
import sqlalchemy as sa

revision = "c4d5e6f7a8b9"
down_revision = "b2c3d4e5f6a7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("st_grade", "value", existing_type=sa.Float(), nullable=True)
    op.add_column("st_grade", sa.Column("is_locked", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.execute("UPDATE st_grade SET value = NULL WHERE value = 0")
    op.add_column("user", sa.Column("academic_semester", sa.Integer(), nullable=True))
    op.add_column("user", sa.Column("academic_year", sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column("user", "academic_year")
    op.drop_column("user", "academic_semester")
    op.drop_column("st_grade", "is_locked")
    op.execute("UPDATE st_grade SET value = 0 WHERE value IS NULL")
    op.alter_column("st_grade", "value", existing_type=sa.Float(), nullable=False)
