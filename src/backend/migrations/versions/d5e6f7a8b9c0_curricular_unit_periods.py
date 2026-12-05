"""Associate curricular units and their grades with stable IDs and periods."""
from alembic import op
import sqlalchemy as sa

revision = "d5e6f7a8b9c0"
down_revision = "c4d5e6f7a8b9"
branch_labels = None
depends_on = None


def _drop_constraints(table, kind, referenced_table=None):
    reference = f"AND confrelid = '{referenced_table}'::regclass" if referenced_table else ""
    op.execute(f"""
        DO $$
        DECLARE item record;
        BEGIN
            FOR item IN SELECT conname FROM pg_constraint
                WHERE conrelid = '{table}'::regclass AND contype = '{kind}' {reference}
            LOOP
                EXECUTE 'ALTER TABLE {table} DROP CONSTRAINT ' || quote_ident(item.conname);
            END LOOP;
        END $$;
    """)


def upgrade():
    op.execute('LOCK TABLE "user", st_curricular_unit, st_grade IN ACCESS EXCLUSIVE MODE')
    op.add_column("st_curricular_unit", sa.Column("id", sa.Integer(), sa.Identity(), nullable=False))
    op.add_column("st_curricular_unit", sa.Column("semester", sa.Integer(), nullable=True))
    op.add_column("st_curricular_unit", sa.Column("academic_year", sa.String(), nullable=True))
    op.execute("""
        UPDATE st_curricular_unit cu
        SET semester = u.academic_semester, academic_year = u.academic_year
        FROM "user" u
        WHERE cu.user_id = u.id AND u.academic_semester IN (1, 2)
          AND u.academic_year ~ '^[0-9]{4}/[0-9]{4}$'
          AND CASE WHEN u.academic_year ~ '^[0-9]{4}/[0-9]{4}$'
              THEN split_part(u.academic_year, '/', 1)::integer > 0
               AND split_part(u.academic_year, '/', 2)::integer =
                   split_part(u.academic_year, '/', 1)::integer + 1
              ELSE false END
    """)
    op.add_column("st_grade", sa.Column("curricular_unit_id", sa.Integer(), nullable=True))
    op.execute("""
        UPDATE st_grade g SET curricular_unit_id = cu.id
        FROM st_curricular_unit cu
        WHERE cu.name = g.curricular_unit_name AND cu.user_id = g.user_id
    """)
    op.alter_column("st_grade", "curricular_unit_id", nullable=False)
    _drop_constraints("st_grade", "f", "st_curricular_unit")
    _drop_constraints("st_grade", "p")
    _drop_constraints("st_curricular_unit", "p")
    op.create_primary_key("st_curricular_unit_pkey", "st_curricular_unit", ["id"])
    op.create_unique_constraint("uq_curricular_unit_owner", "st_curricular_unit", ["id", "user_id"])
    op.create_unique_constraint("uq_curricular_unit_period", "st_curricular_unit", ["user_id", "name", "academic_year", "semester"])
    op.create_check_constraint(
        "ck_curricular_unit_period", "st_curricular_unit",
        "(semester IS NULL AND academic_year IS NULL) OR "
        "(semester IS NOT NULL AND semester IN (1, 2) AND academic_year IS NOT NULL)",
    )
    op.create_primary_key("st_grade_pkey", "st_grade", ["id", "curricular_unit_id", "user_id"])
    op.create_foreign_key("fk_grade_to_uc_composite", "st_grade", "st_curricular_unit", ["curricular_unit_id", "user_id"], ["id", "user_id"])
    op.drop_column("st_grade", "curricular_unit_name")


def downgrade():
    op.execute('LOCK TABLE st_curricular_unit, st_grade IN ACCESS EXCLUSIVE MODE')
    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM st_curricular_unit GROUP BY user_id, name HAVING count(*) > 1
            ) THEN
                RAISE EXCEPTION 'Cannot downgrade: same-name curricular units exist in different periods';
            END IF;
        END $$;
    """)
    op.add_column("st_grade", sa.Column("curricular_unit_name", sa.String(), nullable=True))
    op.execute("""
        UPDATE st_grade g SET curricular_unit_name = cu.name
        FROM st_curricular_unit cu WHERE cu.id = g.curricular_unit_id AND cu.user_id = g.user_id
    """)
    op.alter_column("st_grade", "curricular_unit_name", nullable=False)
    _drop_constraints("st_grade", "f", "st_curricular_unit")
    _drop_constraints("st_grade", "p")
    _drop_constraints("st_curricular_unit", "p")
    op.drop_constraint("uq_curricular_unit_owner", "st_curricular_unit", type_="unique")
    op.drop_constraint("uq_curricular_unit_period", "st_curricular_unit", type_="unique")
    op.drop_constraint("ck_curricular_unit_period", "st_curricular_unit", type_="check")
    op.create_primary_key("st_curricular_unit_pkey", "st_curricular_unit", ["name", "user_id"])
    op.create_primary_key("st_grade_pkey", "st_grade", ["id", "curricular_unit_name", "user_id"])
    op.create_foreign_key("fk_grade_to_uc_composite", "st_grade", "st_curricular_unit", ["curricular_unit_name", "user_id"], ["name", "user_id"])
    op.drop_column("st_grade", "curricular_unit_id")
    op.drop_column("st_curricular_unit", "id")
    op.drop_column("st_curricular_unit", "semester")
    op.drop_column("st_curricular_unit", "academic_year")
