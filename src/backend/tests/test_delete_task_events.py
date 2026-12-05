import os
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from sqlalchemy import event, text
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, create_engine, select

from exception import NotFoundException
from repository.sql.models.models import (
    FocusSessionModel, STEventModel, STEventTagModel, STTaskModel,
    STTaskTagModel, TagModel,
)
from repository.sql.study_tracker import repo_sql
from service import study_tracker


NOW = datetime(2026, 11, 30, 15, 0)


class FixedDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        return NOW


class DeleteTaskEventsTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")

        @event.listens_for(self.engine, "connect")
        def enable_foreign_keys(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

        with self.engine.begin() as conn:
            conn.execute(text('CREATE TABLE "user" (id INTEGER PRIMARY KEY)'))
            conn.execute(text('INSERT INTO "user" (id) VALUES (7), (8)'))
        for model in (TagModel, STTaskModel, STEventModel, STTaskTagModel,
                      STEventTagModel, FocusSessionModel):
            model.__table__.create(self.engine)
        self.repo = repo_sql.StudyTrackerSqlRepo()
        self.engine_patch = patch.object(repo_sql, "engine", self.engine)
        self.clock_patch = patch.object(repo_sql, "datetime", FixedDatetime)
        self.engine_patch.start()
        self.clock_patch.start()
        self.addCleanup(self.engine_patch.stop)
        self.addCleanup(self.clock_patch.stop)
        self.addCleanup(self.engine.dispose)

    def seed(self):
        with Session(self.engine) as session:
            session.add(TagModel(id=1, name_pt="Estudo", color="#000", is_global=True))
            for task_id, user_id, parent in [(1, 7, None), (2, 7, 1), (3, 7, None), (1, 8, None)]:
                session.add(STTaskModel(
                    id=task_id, user_id=user_id, title="Task", description="",
                    priority="low", status="not_completed", parent_task_id=parent,
                    parent_user_id=user_id if parent else None,
                ))
            session.flush()
            for event_id, user_id, task_id, start, end, active in [
                (1, 7, 1, NOW - timedelta(hours=2), NOW - timedelta(hours=1), True),
                (2, 7, 1, NOW - timedelta(minutes=10), NOW + timedelta(minutes=10), True),
                (3, 7, 1, NOW, NOW + timedelta(hours=1), True),
                (4, 7, 1, NOW + timedelta(seconds=1), NOW + timedelta(hours=1), True),
                (5, 7, 1, NOW + timedelta(days=1), NOW + timedelta(days=1, hours=1), False),
                (6, 7, 2, NOW + timedelta(days=1), NOW + timedelta(days=1, hours=1), True),
                (7, 7, 3, NOW + timedelta(days=1), NOW + timedelta(days=1, hours=1), True),
                (8, 8, 1, NOW + timedelta(days=1), NOW + timedelta(days=1, hours=1), True),
            ]:
                session.add(STEventModel(
                    id=event_id, user_id=user_id, task_id=task_id, task_user_id=user_id,
                    start_date=start, end_date=end, title="Event", every_week=False,
                    every_day=False, color="#000", is_active=active,
                ))
            session.flush()
            for event_id in (1, 4, 5):
                session.add(STEventTagModel(event_id=event_id, user_id=7, tag_id=1))
            session.add(STTaskTagModel(task_id=1, user_id=7, tag_id=1))
            session.add(FocusSessionModel(
                user_id=7, id="focus", ended_at=NOW.timestamp(), planned_seconds=60,
                completed=True, intervals=[[1, 61]], task_ids=[1],
            ))
            session.commit()

    def test_delete_preserves_started_events_and_removes_future_events_and_tags(self):
        self.seed()
        self.repo.delete_task(7, 1)
        with Session(self.engine) as session:
            self.assertIsNone(session.get(STTaskModel, (1, 7)))
            for event_id in (1, 2, 3):
                stored = session.get(STEventModel, (event_id, 7))
                self.assertIsNotNone(stored)
                self.assertIsNone(stored.task_id)
                self.assertIsNone(stored.task_user_id)
            for event_id in (4, 5):
                self.assertIsNone(session.get(STEventModel, (event_id, 7)))
                self.assertIsNone(session.get(STEventTagModel, (1, event_id)))
            self.assertIsNotNone(session.get(STEventTagModel, (1, 1)))
            self.assertIsNone(session.get(STTaskTagModel, (1, 1)))
            self.assertIsNone(session.get(STTaskModel, (2, 7)).parent_task_id)
            self.assertEqual(session.get(STEventModel, (6, 7)).task_id, 2)
            self.assertEqual(session.get(STEventModel, (7, 7)).task_id, 3)
            self.assertEqual(session.get(STEventModel, (8, 8)).task_id, 1)
            self.assertIsNotNone(session.get(STTaskModel, (1, 8)))
            self.assertEqual(session.get(FocusSessionModel, (7, "focus")).task_ids, [1])
            self.assertIsNotNone(session.get(TagModel, 1))

    def test_nonexistent_or_other_users_task_does_not_change_events(self):
        self.seed()
        with self.assertRaises(NotFoundException):
            self.repo.delete_task(8, 2)
        with Session(self.engine) as session:
            self.assertEqual(len(session.exec(select(STEventModel)).all()), 8)

    def test_failure_rolls_back_task_events_and_tag_links(self):
        self.seed()
        with self.engine.begin() as conn:
            conn.execute(text("""
                CREATE TRIGGER prevent_event_deletion BEFORE DELETE ON st_event
                BEGIN SELECT RAISE(ABORT, 'delete failed'); END
            """))
        with self.assertRaisesRegex(IntegrityError, "delete failed"):
            self.repo.delete_task(7, 1)
        with Session(self.engine) as session:
            self.assertIsNotNone(session.get(STTaskModel, (1, 7)))
            self.assertEqual(session.get(STEventModel, (1, 7)).task_id, 1)
            self.assertIsNotNone(session.get(STEventModel, (4, 7)))
            self.assertIsNotNone(session.get(STEventTagModel, (1, 4)))

    def test_service_does_not_convert_database_errors_to_not_found(self):
        with patch.object(study_tracker, "study_tracker_repo") as repo:
            repo.delete_task.side_effect = RuntimeError("database unavailable")
            with self.assertRaisesRegex(RuntimeError, "database unavailable"):
                study_tracker.delete_task(7, 1)


if __name__ == "__main__":
    unittest.main()
