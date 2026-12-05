"""Create Notes folders ("<year>" > "<n>.º Semestre" > "<UC>") for existing curricular units."""
from alembic import op

revision = "e7f8a9b0c1d2"
down_revision = "d5e6f7a8b9c0"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        INSERT INTO st_archive (name, user_id, parent_archive_id)
        SELECT DISTINCT cu.academic_year, cu.user_id, NULL::integer
        FROM st_curricular_unit cu
        WHERE cu.semester IS NOT NULL AND cu.academic_year IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM st_archive a
            WHERE a.user_id = cu.user_id AND a.name = cu.academic_year AND a.parent_archive_id IS NULL
          )
    """)
    op.execute("""
        INSERT INTO st_archive (name, user_id, parent_archive_id)
        SELECT DISTINCT cu.semester || '.º Semestre', cu.user_id, year_folder.id
        FROM st_curricular_unit cu
        JOIN LATERAL (
            SELECT a.id FROM st_archive a
            WHERE a.user_id = cu.user_id AND a.name = cu.academic_year AND a.parent_archive_id IS NULL
            ORDER BY a.id LIMIT 1
        ) year_folder ON TRUE
        WHERE cu.semester IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM st_archive a
            WHERE a.user_id = cu.user_id AND a.name = cu.semester || '.º Semestre' AND a.parent_archive_id = year_folder.id
          )
    """)
    op.execute("""
        INSERT INTO st_archive (name, user_id, parent_archive_id)
        SELECT DISTINCT cu.name, cu.user_id, semester_folder.id
        FROM st_curricular_unit cu
        JOIN LATERAL (
            SELECT a.id FROM st_archive a
            WHERE a.user_id = cu.user_id AND a.name = cu.academic_year AND a.parent_archive_id IS NULL
            ORDER BY a.id LIMIT 1
        ) year_folder ON TRUE
        JOIN LATERAL (
            SELECT a.id FROM st_archive a
            WHERE a.user_id = cu.user_id AND a.name = cu.semester || '.º Semestre' AND a.parent_archive_id = year_folder.id
            ORDER BY a.id LIMIT 1
        ) semester_folder ON TRUE
        WHERE cu.semester IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM st_archive a
            WHERE a.user_id = cu.user_id AND a.name = cu.name AND a.parent_archive_id = semester_folder.id
          )
    """)


def downgrade():
    # Folders may already contain user notes, so they are intentionally kept.
    pass
