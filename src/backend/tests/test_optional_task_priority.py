import importlib.util
import io
import os
from pathlib import Path
import unittest
from unittest.mock import patch

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text
from sqlalchemy.dialects import postgresql
from sqlmodel import Session, create_engine

from domain.study_tracker import Priority, Task
from repository.sql.models.models import STEventModel, STEventTagModel, STTaskModel, STTaskTagModel, TagModel
from repository.sql.study_tracker import repo_sql
from router.study_tracker.dtos.input_dtos import CreateTaskInputDto
from router.study_tracker.dtos.output_dtos import UserTaskOutputDto


class OptionalTaskPriorityTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        with self.engine.begin() as conn:
            conn.execute(text('CREATE TABLE "user" (id INTEGER PRIMARY KEY)'))
            conn.execute(text('INSERT INTO "user" (id) VALUES (7)'))
        for model in (TagModel, STTaskModel, STEventModel, STTaskTagModel, STEventTagModel):
            model.__table__.create(self.engine)
        self.engine_patch = patch.object(repo_sql, "engine", self.engine)
        self.engine_patch.start()
        self.addCleanup(self.engine_patch.stop)
        self.addCleanup(self.engine.dispose)
        self.repo = repo_sql.StudyTrackerSqlRepo()

    def task(self, **overrides):
        values = dict(title="Task", tags=[], status="not_completed", subTasks=[])
        values.update(overrides)
        return Task.from_create_task_input_dto(CreateTaskInputDto(**values))

    def test_create_read_edit_and_order_tasks_without_priority(self):
        with Session(self.engine) as session:
            for task_id, priority in enumerate((None, "low", "medium", "high"), 1):
                self.repo.create_task_with_parent(self.task(priority=priority), task_id, 7, None, None, session)
        self.assertIsNone(self.repo.get_task(7, 1).priority)
        result = self.repo.get_tasks(7, True, False, False, None, None)
        self.assertEqual([task.priority for task in result], ["high", "medium", "low", None])
        self.assertIsNone(UserTaskOutputDto.from_Task(self.repo.get_task(7, 1)).priority)
        self.repo.update_task(7, 1, self.task(priority="high"))
        self.assertEqual(self.repo.get_task(7, 1).priority, "high")
        self.repo.update_task(7, 1, self.task(priority=None))
        self.assertIsNone(self.repo.get_task(7, 1).priority)

    def test_omitted_and_subtask_priorities_remain_unset(self):
        task = self.task(subTasks=[dict(title="Child", tags=[], status="not_completed", subTasks=[])])
        self.assertIsNone(task.priority)
        self.assertIsNone(task.sub_tasks[0].priority)
        self.assertLess(Priority.from_str(None).value, Priority.LOW.value)


class OptionalPriorityMigrationTests(unittest.TestCase):
    def test_migration_preserves_existing_values_and_downgrade_requires_no_nulls(self):
        path = Path(__file__).resolve().parents[1] / "migrations" / "versions" / "b2c3d4e5f6a7_optional_task_priority.py"
        spec = importlib.util.spec_from_file_location("optional_priority_migration", path)
        migration = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(migration)
        for operation, expected in ((migration.upgrade, "DROP NOT NULL"), (migration.downgrade, "SET NOT NULL")):
            output = io.StringIO()
            context = MigrationContext.configure(dialect=postgresql.dialect(), opts={"as_sql": True, "output_buffer": output})
            with Operations.context(context):
                operation()
            self.assertIn(expected, output.getvalue())
            self.assertNotIn("UPDATE", output.getvalue())


if __name__ == "__main__":
    unittest.main()
