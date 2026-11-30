"""Move account metrics into the shared user row without losing values."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "a8c9d0e1f2b3"
down_revision = "e6a7b8c9d0e1"
branch_labels = None
depends_on = None

INTEGER_FIELDS = (
    "login_streak",
    "completed_challenges_count",
    "challenge_completion_streak",
    "challenges_completed_in_current_level",
    "study_sessions_completed",
    "total_points",
    "total_pomodoro_cycles",
)
METRIC_FIELDS = INTEGER_FIELDS + (
    "last_login_at",
    "completed_challenges",
    "current_challenge_level",
    "last_challenge_completion_date",
)


def _columns():
    return [
        *(sa.Column(name, sa.Integer(), nullable=False, server_default=sa.text("0"))
          for name in INTEGER_FIELDS),
        sa.Column("last_login_at", sa.DateTime(), nullable=True),
        sa.Column("completed_challenges", postgresql.ARRAY(sa.String()),
                  nullable=False, server_default=sa.text("'{}'::varchar[]")),
        sa.Column("current_challenge_level", sa.Integer(), nullable=True),
        sa.Column("last_challenge_completion_date", sa.Date(), nullable=True),
    ]


def _validate_copy(source, target, source_key, target_key):
    comparisons = " OR ".join(
        f't."{name}" IS DISTINCT FROM s."{name}"' for name in METRIC_FIELDS
    )
    op.execute(sa.text(f"""
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM "{source}" s
                LEFT JOIN "{target}" t ON t."{target_key}" = s."{source_key}"
                WHERE t."{target_key}" IS NULL OR {comparisons}
            ) THEN
                RAISE EXCEPTION 'Metrics migration verification failed';
            END IF;
        END $$;
    """))


def upgrade():
    # Prevent concurrent writes even if a client was not stopped for deployment.
    op.execute('LOCK TABLE "user", "user_metrics" IN ACCESS EXCLUSIVE MODE')
    for column in _columns():
        op.add_column("user", column)
    assignments = ", ".join(f'"{name}" = m."{name}"' for name in METRIC_FIELDS)
    op.execute(sa.text(f"""
        UPDATE "user" u SET {assignments}
        FROM user_metrics m WHERE u.id = m.user_id
    """))
    _validate_copy("user_metrics", "user", "user_id", "id")
    op.drop_table("user_metrics")
    for name in INTEGER_FIELDS + ("completed_challenges",):
        op.alter_column("user", name, server_default=None)


def downgrade():
    op.execute('LOCK TABLE "user" IN ACCESS EXCLUSIVE MODE')
    op.create_table(
        "user_metrics",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("user.id"), primary_key=True),
        *_columns(),
    )
    names = ", ".join(f'"{name}"' for name in METRIC_FIELDS)
    op.execute(sa.text(f"""
        INSERT INTO user_metrics (user_id, {names})
        SELECT id, {names} FROM "user"
    """))
    _validate_copy("user", "user_metrics", "id", "user_id")
    for name in METRIC_FIELDS:
        op.drop_column("user", name)
    for name in INTEGER_FIELDS + ("completed_challenges",):
        op.alter_column("user_metrics", name, server_default=None)
