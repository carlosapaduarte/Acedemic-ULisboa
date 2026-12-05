import importlib.util
import io
import os
from pathlib import Path
import unittest
from unittest.mock import patch

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.dialects import postgresql
from sqlmodel import Session, create_engine

from domain.study_tracker import Grade
from exception import AlreadyExistsException, InvalidInputException, NotFoundException
from repository.sql.models.models import STArchiveModel, STCurricularUnitModel, STFileModel, STGradeModel, TagModel, UserTagLink
from repository.sql.study_tracker import repo_sql
from router.commons.common import update_user_tag
from router.study_tracker.dtos.input_dtos import (
    AcademicPeriodDto, CreateCurricularUnitInputDto, CreateGradeInputDto, UpdateGradeValueDto, UpdateTagInputDto,
)


class CurricularUnitGradeTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        with self.engine.begin() as conn:
            conn.execute(text('PRAGMA foreign_keys=ON'))
            conn.execute(text('CREATE TABLE "user" (id INTEGER PRIMARY KEY)'))
            conn.execute(text('INSERT INTO "user" (id) VALUES (1), (2)'))
        STCurricularUnitModel.__table__.create(self.engine)
        STGradeModel.__table__.create(self.engine)
        TagModel.__table__.create(self.engine)
        UserTagLink.__table__.create(self.engine)
        STArchiveModel.__table__.create(self.engine)
        STFileModel.__table__.create(self.engine)
        with self.engine.begin() as conn:
            conn.execute(text("INSERT INTO st_curricular_unit (id, name, user_id, ects, min_grade, semester, academic_year) VALUES (1, 'Math', 1, 6, 9.5, 1, '2026/2027'), (2, 'Math', 2, 6, 9.5, 1, '2026/2027'), (3, 'Other', 1, 6, 9.5, 1, '2026/2027')"))
        patcher = patch.object(repo_sql, "engine", self.engine)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(self.engine.dispose)
        self.repo = repo_sql.StudyTrackerSqlRepo()

    def test_grade_states_and_ownership(self):
        self.repo.create_grade(1, 1, Grade(None, "Exam", None, 100))
        grade = next(unit for unit in self.repo.get_curricular_units(1) if unit.name == "Math").grades[0]
        self.assertIsNone(grade.value)
        with self.assertRaises(InvalidInputException):
            self.repo.update_grade_lock(1, 1, grade.id, True)
        self.repo.update_grade_value(1, 1, grade.id, 0)
        self.repo.update_grade_lock(1, 1, grade.id, True)
        saved = next(unit for unit in self.repo.get_curricular_units(1) if unit.name == "Math").grades[0]
        self.assertEqual(saved.value, 0)
        self.assertTrue(saved.is_locked)
        with self.assertRaises(InvalidInputException):
            self.repo.update_grade_value(1, 1, grade.id, 12)
        with self.assertRaises(InvalidInputException):
            self.repo.delete_grade(1, 1, grade.id)
        for user, unit in ((2, 2), (1, 3)):
            with self.assertRaises(NotFoundException):
                self.repo.update_grade_value(user, unit, grade.id, 12)
        self.repo.update_grade_lock(1, 1, grade.id, False)
        self.repo.update_grade_value(1, 1, grade.id, None)
        saved = next(unit for unit in self.repo.get_curricular_units(1) if unit.name == "Math").grades[0]
        self.assertIsNone(saved.value)
        self.assertFalse(saved.is_locked)
        self.repo.delete_grade(1, 1, grade.id)

    def test_total_weight_is_enforced(self):
        self.repo.create_grade(1, 1, Grade(None, "Exam", None, 60))
        with self.assertRaises(InvalidInputException):
            self.repo.create_grade(1, 1, Grade(None, "Test", None, 41))
        self.repo.create_grade(1, 1, Grade(None, "Test", None, 40))

    def test_same_name_in_different_periods_has_independent_grades_and_shared_tag(self):
        with patch.object(repo_sql.CommonsSqlRepo, "get_user_or_raise"):
            self.repo.create_curricular_unit(1, "Math", 6, 9.5, 2, "2026/2027")
            self.repo.create_curricular_unit(1, "Math", 6, 9.5, 1, "2027/2028")
            with self.assertRaises(AlreadyExistsException):
                self.repo.create_curricular_unit(1, "Math", 6, 9.5, 2, "2026/2027")
        repeated = self.repo.get_curricular_units(1, 2, "2026/2027")[0]
        self.assertNotEqual(repeated.id, 1)
        self.repo.create_grade(1, 1, Grade(None, "Exam", 8, 100))
        self.repo.create_grade(1, repeated.id, Grade(None, "Exam", 18, 100))
        first = next(unit for unit in self.repo.get_curricular_units(1, 1, "2026/2027") if unit.id == 1)
        second = self.repo.get_curricular_units(1, 2, "2026/2027")[0]
        self.assertEqual(first.grades[0].value, 8)
        self.assertEqual(second.grades[0].value, 18)
        self.assertEqual(self.repo.get_curricular_units(1, 2, "2027/2028"), [])
        self.assertEqual(len(self.repo.get_curricular_units(2)), 1)
        with self.engine.connect() as connection:
            self.assertEqual(connection.execute(text("SELECT count(*) FROM tags")).scalar(), 1)

    def test_renaming_and_moving_preserves_grade_identity_and_rejects_conflicts(self):
        self.repo.create_grade(1, 1, Grade(None, "Exam", 14, 100))
        grade = next(unit for unit in self.repo.get_curricular_units(1) if unit.id == 1).grades[0]
        self.repo.update_grade_lock(1, 1, grade.id, True)
        self.repo.update_curricular_unit(1, 1, "Renamed", 9, 10, 16, 2, "2025/2026")
        moved = self.repo.get_curricular_units(1, 2, "2025/2026")[0]
        self.assertEqual((moved.id, moved.name), (1, "Renamed"))
        self.assertEqual((moved.grades[0].id, moved.grades[0].value, moved.grades[0].is_locked), (grade.id, 14, True))
        self.assertNotIn(1, [unit.id for unit in self.repo.get_curricular_units(1, 1, "2026/2027")])
        with self.assertRaises(AlreadyExistsException):
            self.repo.update_curricular_unit(1, 1, "Other", 9, 10, 16, 1, "2026/2027")
        with self.assertRaises(NotFoundException):
            self.repo.update_curricular_unit(2, 1, "Changed", 9, 10, 16, 1, "2026/2027")
        with self.assertRaises(NotFoundException):
            self.repo.delete_curricular_unit(2, 1)
        with self.assertRaises(InvalidInputException):
            self.repo.update_curricular_unit(1, 1, "Renamed", 9, 10, 16, None, None)

    def test_unassigned_units_are_not_in_filtered_results_and_can_be_assigned(self):
        with self.engine.begin() as connection:
            connection.execute(text("UPDATE st_curricular_unit SET semester = NULL, academic_year = NULL WHERE id = 1"))
        self.assertEqual(len(self.repo.get_curricular_units(1)), 2)
        self.assertEqual([unit.id for unit in self.repo.get_curricular_units(1, 1, "2026/2027")], [3])
        self.repo.update_curricular_unit(1, 1, "Math", 6, 9.5, None, 2, "2024/2025")
        self.assertEqual([unit.id for unit in self.repo.get_curricular_units(1, 2, "2024/2025")], [1])

    def test_uc_tag_rename_updates_all_periods_without_moving_grades_or_other_users(self):
        with patch.object(repo_sql.CommonsSqlRepo, "get_user_or_raise"):
            self.repo.create_curricular_unit(1, "Math", 6, 9.5, 2, "2026/2027")
        self.repo.create_grade(1, 1, Grade(None, "Exam", 14, 100))
        grade = next(unit for unit in self.repo.get_curricular_units(1) if unit.id == 1).grades[0]
        self.repo.update_grade_lock(1, 1, grade.id, True)
        with Session(self.engine) as session:
            tag = session.exec(repo_sql.select(TagModel)).one()
            update_user_tag(tag.id, UpdateTagInputDto(name_pt="Calculus"), 1, session)
        renamed = [unit for unit in self.repo.get_curricular_units(1) if unit.name == "Calculus"]
        self.assertEqual({unit.semester for unit in renamed}, {1, 2})
        first = next(unit for unit in renamed if unit.id == 1)
        self.assertEqual((first.grades[0].id, first.grades[0].value, first.grades[0].is_locked), (grade.id, 14, True))
        self.assertEqual(self.repo.get_curricular_units(2)[0].name, "Math")

    def test_tag_rename_rejects_conflicting_periods_and_duplicate_tags(self):
        with patch.object(repo_sql.CommonsSqlRepo, "get_user_or_raise"):
            self.repo.create_curricular_unit(1, "Math", 6, 9.5, 2, "2026/2027")
            self.repo.create_curricular_unit(1, "Algebra", 6, 9.5, 1, "2027/2028")
        for new_name in ("Other", "Algebra"):
            with Session(self.engine) as session:
                tag = session.exec(repo_sql.select(TagModel).where(TagModel.name_pt == "Math")).one()
                with self.assertRaises(HTTPException) as error:
                    update_user_tag(tag.id, UpdateTagInputDto(name_pt=new_name), 1, session)
                self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(len([unit for unit in self.repo.get_curricular_units(1) if unit.name == "Math"]), 2)

    def test_renaming_one_occurrence_preserves_the_shared_old_tag(self):
        with patch.object(repo_sql.CommonsSqlRepo, "get_user_or_raise"):
            self.repo.create_curricular_unit(1, "Math", 6, 9.5, 2, "2026/2027")
        self.repo.update_curricular_unit(1, 1, "Calculus", 6, 9.5, None, 1, "2026/2027")
        with Session(self.engine) as session:
            self.assertEqual({tag.name_pt for tag in session.exec(repo_sql.select(TagModel)).all()}, {"Math", "Calculus"})
        self.assertEqual(self.repo.get_curricular_units(1, 2, "2026/2027")[0].name, "Math")

    def folder_paths(self, user_id=1):
        with Session(self.engine) as session:
            archives = {a.id: a for a in session.exec(repo_sql.select(STArchiveModel).where(STArchiveModel.user_id == user_id)).all()}
        def path(archive):
            return path(archives[archive.parent_archive_id]) + [archive.name] if archive.parent_archive_id else [archive.name]
        return sorted(" > ".join(path(a)) for a in archives.values())

    def test_creating_a_uc_creates_its_period_folder_once(self):
        with patch.object(repo_sql.CommonsSqlRepo, "get_user_or_raise"):
            self.repo.create_curricular_unit(1, "Math", 6, 9.5, 2, "2026/2027")
            self.repo.create_curricular_unit(1, "Physics", 6, 9.5, 2, "2026/2027")
            self.repo.create_curricular_unit(1, "Math", 6, 9.5, 1, "2027/2028")
        self.assertEqual(self.folder_paths(), [
            "2026/2027", "2026/2027 > 2.º Semestre", "2026/2027 > 2.º Semestre > Math",
            "2026/2027 > 2.º Semestre > Physics", "2027/2028", "2027/2028 > 1.º Semestre",
            "2027/2028 > 1.º Semestre > Math",
        ])
        self.assertEqual(self.folder_paths(2), [])

    def test_editing_a_uc_moves_its_folder_and_notes(self):
        with patch.object(repo_sql.CommonsSqlRepo, "get_user_or_raise"):
            self.repo.create_curricular_unit(1, "Math", 6, 9.5, 2, "2026/2027")
        with Session(self.engine) as session:
            folder = session.exec(repo_sql.select(STArchiveModel).where(STArchiveModel.name == "Math")).one()
            folder_id = folder.id
            session.add(STFileModel(name="Summary", text="", user_id=1, archive_id=folder_id))
            session.commit()
        unit_id = self.repo.get_curricular_units(1, 2, "2026/2027")[0].id
        self.repo.update_curricular_unit(1, unit_id, "Calculus", 6, 9.5, None, 1, "2027/2028")
        self.assertIn("2027/2028 > 1.º Semestre > Calculus", self.folder_paths())
        self.assertNotIn("2026/2027 > 2.º Semestre > Math", self.folder_paths())
        with Session(self.engine) as session:
            moved = session.get(STArchiveModel, folder_id)
            self.assertEqual((moved.name, [f.name for f in moved.files]), ("Calculus", ["Summary"]))

    def test_uc_tag_rename_renames_folders(self):
        with patch.object(repo_sql.CommonsSqlRepo, "get_user_or_raise"):
            self.repo.create_curricular_unit(1, "Math", 6, 9.5, 2, "2026/2027")
        with Session(self.engine) as session:
            tag = session.exec(repo_sql.select(TagModel)).one()
            update_user_tag(tag.id, UpdateTagInputDto(name_pt="Calculus"), 1, session)
        self.assertIn("2026/2027 > 2.º Semestre > Calculus", self.folder_paths())
        self.assertNotIn("2026/2027 > 2.º Semestre > Math", self.folder_paths())

    def test_input_validation(self):
        for invalid in (-1, 21, float("nan")):
            with self.assertRaises(ValidationError):
                UpdateGradeValueDto(value=invalid)
        for invalid in (0, -1, 101, float("inf")):
            with self.assertRaises(ValidationError):
                CreateGradeInputDto(name="Exam", weight=invalid)
        with self.assertRaises(ValidationError):
            CreateCurricularUnitInputDto(name=" ", ects=6, semester=1, academic_year="2026/2027")
        with self.assertRaises(ValidationError):
            AcademicPeriodDto(semester=1, academic_year="2025/2027")
        self.assertEqual(AcademicPeriodDto(semester=1, academic_year="2025/2026").semester, 1)
        for period in (
            {"semester": 3, "academic_year": "2026/2027"},
            {"semester": 1, "academic_year": "2026/2028"},
            {"semester": None, "academic_year": "2026/2027"},
            {"semester": 1, "academic_year": None},
            {"semester": 1, "academic_year": "0000/0001"},
        ):
            with self.assertRaises(ValidationError):
                AcademicPeriodDto(**period)
        with self.assertRaises(ValidationError):
            CreateCurricularUnitInputDto(name="Math", semester=None, academic_year=None)


class CurricularUnitMigrationTests(unittest.TestCase):
    def test_migration_explicitly_converts_legacy_zero_and_reverses_nullability(self):
        path = Path(__file__).resolve().parents[1] / "migrations" / "versions" / "c4d5e6f7a8b9_curricular_unit_grade_states.py"
        spec = importlib.util.spec_from_file_location("grade_states_migration", path)
        migration = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(migration)
        for operation, snippets in (
            (migration.upgrade, ("DROP NOT NULL", "SET value = NULL WHERE value = 0", "is_locked")),
            (migration.downgrade, ("SET value = 0 WHERE value IS NULL", "SET NOT NULL")),
        ):
            output = io.StringIO()
            context = MigrationContext.configure(dialect=postgresql.dialect(), opts={"as_sql": True, "output_buffer": output})
            with Operations.context(context):
                operation()
            for snippet in snippets:
                self.assertIn(snippet, output.getvalue())


if __name__ == "__main__":
    unittest.main()
