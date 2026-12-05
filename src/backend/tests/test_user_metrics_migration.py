import importlib.util
import io
import os
from pathlib import Path
import unittest

from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy.dialects import postgresql

BACKEND = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "merge_user_metrics",
    BACKEND / "migrations" / "versions" / "a8c9d0e1f2b3_merge_user_metrics_into_user.py",
)
migration = importlib.util.module_from_spec(spec)
spec.loader.exec_module(migration)


class MetricsMigrationSqlTests(unittest.TestCase):
    def render(self, operation):
        output = io.StringIO()
        context = MigrationContext.configure(
            dialect=postgresql.dialect(),
            opts={"as_sql": True, "output_buffer": output},
        )
        with Operations.context(context):
            operation()
        return output.getvalue()

    def test_upgrade_verifies_every_field_before_dropping_old_table(self):
        sql = self.render(migration.upgrade)
        self.assertIn('LOCK TABLE "user", "user_metrics"', sql)
        self.assertIn('UPDATE "user"', sql)
        self.assertLess(sql.index("UPDATE"), sql.index("RAISE EXCEPTION"))
        self.assertLess(sql.index("RAISE EXCEPTION"), sql.index("DROP TABLE user_metrics"))
        for name in migration.METRIC_FIELDS:
            self.assertIn(f't."{name}" IS DISTINCT FROM s."{name}"', sql)
            self.assertIn(f'"{name}" = m."{name}"', sql)
        self.assertIn("LEFT JOIN", sql)
        self.assertIn("DEFAULT '{}'::varchar[] NOT NULL", sql)

    def test_downgrade_copies_and_validates_before_dropping_columns(self):
        sql = self.render(migration.downgrade)
        self.assertIn("CREATE TABLE user_metrics", sql)
        self.assertIn('REFERENCES "user" (id)', sql)
        self.assertIn("INSERT INTO user_metrics", sql)
        self.assertLess(sql.index("INSERT INTO"), sql.index("RAISE EXCEPTION"))
        self.assertLess(sql.index("RAISE EXCEPTION"), sql.index("DROP COLUMN"))
        for name in migration.METRIC_FIELDS:
            self.assertIn(f't."{name}" IS DISTINCT FROM s."{name}"', sql)

    def test_revision_is_on_the_single_head_branch(self):
        script = ScriptDirectory(str(BACKEND / "migrations"))
        self.assertEqual(script.get_heads(), ["e7f8a9b0c1d2"])
        self.assertEqual(script.get_revision("b2c3d4e5f6a7").down_revision, migration.revision)
        self.assertEqual(migration.down_revision, "e6a7b8c9d0e1")


@unittest.skipUnless(
    os.getenv("MERGE_TEST_DATABASE_URL"),
    "Set MERGE_TEST_DATABASE_URL to a dedicated PostgreSQL test database",
)
class MetricsMigrationPostgresTests(unittest.TestCase):
    def setUp(self):
        from uuid import uuid4
        from sqlalchemy import create_engine
        from sqlmodel import SQLModel
        from repository.sql.models.models import UserModel

        self.schema = "metrics_merge_" + uuid4().hex
        self.admin = create_engine(os.environ["MERGE_TEST_DATABASE_URL"])
        self.addCleanup(self.admin.dispose)
        self.assertEqual(self.admin.dialect.name, "postgresql")
        with self.admin.begin() as connection:
            connection.exec_driver_sql(f'CREATE SCHEMA "{self.schema}"')
        self.addCleanup(self.drop_schema)
        self.engine = create_engine(
            os.environ["MERGE_TEST_DATABASE_URL"],
            connect_args={"options": f"-csearch_path={self.schema}"},
        )
        self.addCleanup(self.engine.dispose)
        SQLModel.metadata.create_all(self.engine)
        self.assertIn("total_pomodoro_cycles", UserModel.__table__.columns)

    def drop_schema(self):
        with self.admin.begin() as connection:
            connection.exec_driver_sql(f'DROP SCHEMA "{self.schema}" CASCADE')

    def migrate(self, operation):
        with self.engine.begin() as connection:
            with Operations.context(MigrationContext.configure(connection)):
                operation()

    def seed_users(self):
        from datetime import date, datetime
        from sqlmodel import Session
        from repository.sql.models.models import (
            UserModel, League, Badge, UserBadge, STArchiveModel, STFileModel,
        )

        user = UserModel(
            id=7, username="metrics-test", hashed_password="test-only-hash",
            avatar_filename="avatar.png", share_progress=True,
            receive_st_app_notifications=True, study_session_time=None,
            tutorial_progress=["page_tasks"], custom_colors=["#123456"],
            display_name="Test account", login_streak=6,
            last_login_at=datetime(2026, 1, 2, 12),
            completed_challenges=["study", "project"],
            completed_challenges_count=30, current_challenge_level=2,
            challenge_completion_streak=4,
            last_challenge_completion_date=date(2026, 1, 1),
            challenges_completed_in_current_level=8,
            study_sessions_completed=12, total_points=125,
            total_pomodoro_cycles=19,
        )
        with Session(self.engine) as db:
            db.add(user)
            db.add(UserModel(
                id=8, username="no-metrics", avatar_filename=None,
                share_progress=False, receive_st_app_notifications=False,
                study_session_time=None,
            ))
            db.add(League(id=1, code="test", name="Test", rank=1))
            db.commit()
            db.add(Badge(id=1, code="test-badge", title="Test badge",
                         description="Test", criteria_json={}, league_id=1))
            db.add(STArchiveModel(id=1, user_id=7, name="Test notes"))
            db.commit()
            db.add(UserBadge(user_id=7, badge_id=1))
            db.add(STFileModel(id=1, user_id=7, archive_id=1,
                               name="Test note", text="<p><strong>Saved</strong></p>"))
            db.commit()

    def test_upgrade_downgrade_preserves_values_defaults_and_other_data(self):
        from sqlalchemy import inspect, text
        from sqlmodel import Session
        from domain.commons.user_metrics import UserMetrics
        from repository.sql.models.models import UserModel

        self.seed_users()
        self.migrate(migration.downgrade)
        with self.engine.begin() as connection:
            connection.exec_driver_sql("DELETE FROM user_metrics WHERE user_id = 8")
            expected = connection.execute(
                text("SELECT * FROM user_metrics WHERE user_id = 7")
            ).mappings().one()
        self.migrate(migration.upgrade)
        self.assertNotIn("user_metrics", inspect(self.engine).get_table_names())
        with Session(self.engine) as db:
            user = db.get(UserModel, 7)
            actual = UserMetrics.from_user(user).model_dump()
            self.assertEqual(actual, dict(expected))
            self.assertEqual(user.hashed_password, "test-only-hash")
            self.assertEqual(user.tutorial_progress, ["page_tasks"])
            self.assertEqual(user.custom_colors, ["#123456"])
            self.assertEqual(len(user.earned_badges), 1)
            self.assertEqual(user.st_archives[0].files[0].text,
                             "<p><strong>Saved</strong></p>")
            empty = UserMetrics.from_user(db.get(UserModel, 8))
            self.assertEqual(empty.total_pomodoro_cycles, 0)
            self.assertEqual(empty.completed_challenges, [])
            self.assertIsNone(empty.current_challenge_level)
            user.total_pomodoro_cycles += 1
            db.commit()
        self.migrate(migration.downgrade)
        with self.engine.connect() as connection:
            actual = dict(connection.execute(
                text("SELECT * FROM user_metrics WHERE user_id = 7")
            ).mappings().one())
            self.assertEqual(actual, dict(expected) | {"total_pomodoro_cycles": 20})
            self.assertEqual(connection.exec_driver_sql(
                "SELECT count(*) FROM user_metrics"
            ).scalar_one(), 2)
        self.assertNotIn("total_pomodoro_cycles", {
            column["name"] for column in inspect(self.engine).get_columns("user")
        })

    def test_verification_failure_rolls_back_schema_and_keeps_source(self):
        from sqlalchemy import inspect
        from sqlalchemy.exc import DBAPIError
        from unittest.mock import patch

        self.seed_users()
        self.migrate(migration.downgrade)
        validate = migration._validate_copy

        def corrupt_then_validate(source, target, source_key, target_key):
            # Simulate an incorrect copy; PostgreSQL must reject and roll it back.
            from alembic import op
            op.execute('UPDATE "user" SET total_points = 999 WHERE id = 7')
            validate(source, target, source_key, target_key)

        with patch.object(migration, "_validate_copy", side_effect=corrupt_then_validate):
            with self.assertRaises(DBAPIError):
                self.migrate(migration.upgrade)
        self.assertIn("user_metrics", inspect(self.engine).get_table_names())
        self.assertNotIn("total_points", {
            column["name"] for column in inspect(self.engine).get_columns("user")
        })
        with self.engine.connect() as connection:
            self.assertEqual(connection.exec_driver_sql(
                "SELECT total_points FROM user_metrics WHERE user_id = 7"
            ).scalar_one(), 125)

    def test_concurrent_pomodoro_and_profile_writes_preserve_both(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier
        from unittest.mock import patch
        from sqlmodel import Session
        from service.gamification import core
        from repository.sql.models.models import UserModel

        self.seed_users()
        barrier = Barrier(3)

        def increment():
            with Session(self.engine) as db:
                # Cache the old value before competing writers take the lock.
                user = db.get(UserModel, 7)
                self.assertEqual(user.total_pomodoro_cycles, 19)
                barrier.wait(timeout=10)
                core.update_pomodoro_cycle_metrics(db, 7)

        def profile():
            with Session(self.engine) as db:
                user = db.get(UserModel, 7)
                barrier.wait(timeout=10)
                user.display_name = "Updated profile"
                db.commit()

        with patch.object(core, "evaluate_and_award_badges", return_value=([], set())):
            with ThreadPoolExecutor(max_workers=3) as executor:
                jobs = [executor.submit(increment), executor.submit(increment),
                        executor.submit(profile)]
                for job in jobs:
                    job.result(timeout=20)
        with Session(self.engine) as db:
            user = db.get(UserModel, 7)
            self.assertEqual(user.total_pomodoro_cycles, 21)
            self.assertEqual(user.display_name, "Updated profile")

    def test_signup_login_and_challenge_reset_keep_both_apps_metrics(self):
        from sqlmodel import Session
        from repository.sql.commons.repo_sql import CommonsSqlRepo
        from router.commons.dtos.input_dtos import CreateUserInputDto
        from repository.sql.models.models import UserModel
        from service.common import common
        from service.gamification import core

        self.seed_users()
        with Session(self.engine) as db:
            normal = common.create_user(
                db, CreateUserInputDto(username="normal-signup", password="test-only-password")
            )
            saml = CommonsSqlRepo.create_user_from_saml(
                db, "saml-signup", "test-fenix-id", None
            )
            self.assertEqual(normal.metrics.total_points, 0)
            self.assertEqual(normal.metrics.total_pomodoro_cycles, 0)
            self.assertEqual(saml.completed_challenges, [])
            self.assertIsNone(saml.current_challenge_level)
            core.update_login_streak(db, normal.id)
            self.assertEqual(db.get(UserModel, normal.id).login_streak, 1)
            core.update_challenge_completion_metrics(db, 7)
            core.set_user_challenge_level(db, 7, 3, commit=False)
            db.commit()
        with Session(self.engine) as db:
            user = db.get(UserModel, 7)
            self.assertEqual(user.current_challenge_level, 3)
            self.assertEqual(user.challenges_completed_in_current_level, 0)
            self.assertEqual(user.challenge_completion_streak, 0)
            self.assertIsNone(user.last_challenge_completion_date)
            self.assertEqual(user.completed_challenges_count, 31)
            self.assertEqual(user.total_pomodoro_cycles, 19)
            self.assertEqual(user.total_points, 125)
            self.assertEqual(len(user.earned_badges), 1)

    def test_focus_sessions_and_cycles_commit_together_and_retries_do_not_count_twice(self):
        from uuid import uuid4
        from unittest.mock import patch
        from sqlmodel import Session, select
        from repository.sql.models.models import FocusSessionModel, UserModel
        from router.study_tracker.dtos.input_dtos import RecordFocusInputDto
        from service import focus_sessions

        self.seed_users()
        completed = RecordFocusInputDto(
            id=uuid4(), ended_at=4000, planned_seconds=3000, completed=True,
            intervals=[(1000, 4000)], task_ids=[],
        )
        interrupted = RecordFocusInputDto(
            id=uuid4(), ended_at=2500, planned_seconds=3000, completed=False,
            intervals=[(1000, 2500)], task_ids=[],
        )
        with patch.object(focus_sessions, "_evaluate_completed_cycle"):
            for dto in (completed, completed, interrupted):
                with Session(self.engine) as db:
                    focus_sessions.record_focus(db, 7, dto)
            with Session(self.engine) as db:
                with patch.object(db, "commit", side_effect=RuntimeError("Commit failed")):
                    with self.assertRaises(RuntimeError):
                        focus_sessions.record_focus(
                            db, 7, completed.model_copy(update={"id": uuid4()})
                        )
        with Session(self.engine) as db:
            self.assertEqual(db.get(UserModel, 7).total_pomodoro_cycles, 20)
            self.assertEqual(len(db.exec(select(FocusSessionModel)).all()), 2)

    def test_simultaneous_focus_retry_counts_cycle_once(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier
        from uuid import uuid4
        from unittest.mock import patch
        from sqlmodel import Session, select
        from repository.sql.models.models import FocusSessionModel, UserModel
        from router.study_tracker.dtos.input_dtos import RecordFocusInputDto
        from service import focus_sessions

        self.seed_users()
        barrier = Barrier(2)
        dto = RecordFocusInputDto(
            id=uuid4(), ended_at=4000, planned_seconds=3000, completed=True,
            intervals=[(1000, 4000)], task_ids=[],
        )

        def record():
            with Session(self.engine) as db:
                user = db.get(UserModel, 7)
                self.assertEqual(user.total_pomodoro_cycles, 19)
                barrier.wait(timeout=10)
                return focus_sessions.record_focus(db, 7, dto)

        with patch.object(focus_sessions, "_evaluate_completed_cycle"):
            with ThreadPoolExecutor(max_workers=2) as executor:
                jobs = [executor.submit(record), executor.submit(record)]
                for job in jobs:
                    self.assertEqual(job.result(timeout=20), {"seconds": 3000})
        with Session(self.engine) as db:
            self.assertEqual(db.get(UserModel, 7).total_pomodoro_cycles, 20)
            self.assertEqual(len(db.exec(select(FocusSessionModel)).all()), 1)

    def test_simultaneous_program_changes_lock_user_before_creating_batches(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier
        from fastapi import HTTPException
        from sqlmodel import Session, select
        from repository.sql.models.models import BatchModel, UserModel
        from service import academic_challenge

        self.seed_users()
        barrier = Barrier(2)

        def change():
            with Session(self.engine) as db:
                barrier.wait(timeout=10)
                try:
                    return academic_challenge.change_challenge_level(db, 7, 3)
                except HTTPException as error:
                    self.assertEqual(error.status_code, 409)
                    return None

        with ThreadPoolExecutor(max_workers=2) as executor:
            results = [job.result(timeout=20) for job in
                       [executor.submit(change), executor.submit(change)]]
        self.assertEqual(sum(result is not None for result in results), 1)
        with Session(self.engine) as db:
            batches = db.exec(select(BatchModel).where(BatchModel.user_id == 7)).all()
            self.assertEqual(len(batches), 1)
            self.assertEqual(db.get(UserModel, 7).current_challenge_level, 3)


if __name__ == "__main__":
    unittest.main()
