import importlib.util
import io
import os
from pathlib import Path
import unittest
from unittest.mock import patch

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from alembic.migration import MigrationContext
from alembic.operations import Operations
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.dialects import postgresql
from sqlmodel import create_engine

from domain.study_tracker import Grade
from exception import InvalidInputException, NotFoundException
from repository.sql.models.models import STCurricularUnitModel, STGradeModel
from repository.sql.study_tracker import repo_sql
from router.study_tracker.dtos.input_dtos import (
    AcademicPeriodDto, CreateCurricularUnitInputDto, CreateGradeInputDto, UpdateGradeValueDto,
)


class CurricularUnitGradeTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        with self.engine.begin() as conn:
            conn.execute(text('CREATE TABLE "user" (id INTEGER PRIMARY KEY)'))
            conn.execute(text('INSERT INTO "user" (id) VALUES (1), (2)'))
        STCurricularUnitModel.__table__.create(self.engine)
        STGradeModel.__table__.create(self.engine)
        with self.engine.begin() as conn:
            conn.execute(text("INSERT INTO st_curricular_unit (name, user_id, ects, min_grade) VALUES ('Math', 1, 6, 9.5), ('Math', 2, 6, 9.5), ('Other', 1, 6, 9.5)"))
        patcher = patch.object(repo_sql, "engine", self.engine)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(self.engine.dispose)
        self.repo = repo_sql.StudyTrackerSqlRepo()

    def test_grade_states_and_ownership(self):
        self.repo.create_grade(1, "Math", Grade(None, "Exam", None, 100))
        grade = next(unit for unit in self.repo.get_curricular_units(1) if unit.name == "Math").grades[0]
        self.assertIsNone(grade.value)
        with self.assertRaises(InvalidInputException):
            self.repo.update_grade_lock(1, "Math", grade.id, True)
        self.repo.update_grade_value(1, "Math", grade.id, 0)
        self.repo.update_grade_lock(1, "Math", grade.id, True)
        saved = next(unit for unit in self.repo.get_curricular_units(1) if unit.name == "Math").grades[0]
        self.assertEqual(saved.value, 0)
        self.assertTrue(saved.is_locked)
        with self.assertRaises(InvalidInputException):
            self.repo.update_grade_value(1, "Math", grade.id, 12)
        with self.assertRaises(InvalidInputException):
            self.repo.delete_grade(1, "Math", grade.id)
        for user, unit in ((2, "Math"), (1, "Other")):
            with self.assertRaises(NotFoundException):
                self.repo.update_grade_value(user, unit, grade.id, 12)
        self.repo.update_grade_lock(1, "Math", grade.id, False)
        self.repo.update_grade_value(1, "Math", grade.id, None)
        saved = next(unit for unit in self.repo.get_curricular_units(1) if unit.name == "Math").grades[0]
        self.assertIsNone(saved.value)
        self.assertFalse(saved.is_locked)
        self.repo.delete_grade(1, "Math", grade.id)

    def test_total_weight_is_enforced(self):
        self.repo.create_grade(1, "Math", Grade(None, "Exam", None, 60))
        with self.assertRaises(InvalidInputException):
            self.repo.create_grade(1, "Math", Grade(None, "Test", None, 41))
        self.repo.create_grade(1, "Math", Grade(None, "Test", None, 40))

    def test_input_validation(self):
        for invalid in (-1, 21, float("nan")):
            with self.assertRaises(ValidationError):
                UpdateGradeValueDto(value=invalid)
        for invalid in (0, -1, 101, float("inf")):
            with self.assertRaises(ValidationError):
                CreateGradeInputDto(name="Exam", weight=invalid)
        with self.assertRaises(ValidationError):
            CreateCurricularUnitInputDto(name=" ", ects=6)
        with self.assertRaises(ValidationError):
            AcademicPeriodDto(semester=1, academic_year="2025/2027")
        self.assertEqual(AcademicPeriodDto(semester=1, academic_year="2025/2026").semester, 1)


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
