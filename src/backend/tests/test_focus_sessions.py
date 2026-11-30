import os
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from uuid import uuid4

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from fastapi import HTTPException
from pydantic import ValidationError
from router.study_tracker.dtos.input_dtos import RecordFocusInputDto
from service import focus_sessions


class FocusSessionsTests(unittest.TestCase):
    def payload(self, **overrides):
        values = dict(id=uuid4(), ended_at=2500, planned_seconds=3000,
                      completed=False, intervals=[(1000, 2500)], task_ids=[1, 1])
        return RecordFocusInputDto(**(values | overrides))

    def test_deduplication_and_invalid_intervals(self):
        self.assertEqual(self.payload().task_ids, [1])
        for change in (
            {"intervals": [(1000, 2000), (1500, 2500)]},
            {"intervals": [(2500, 2500)]},
            {"intervals": [(1000, 3500)]},
            {"ended_at": float("nan")},
            {"completed": True},
            {"planned_seconds": 100},
        ):
            with self.subTest(change=change), self.assertRaises(ValidationError):
                self.payload(**change)

    def test_record_and_task_time_share_one_commit(self):
        db = MagicMock()
        db.get.return_value = None
        task = SimpleNamespace(id=1, tracked_minutes=10)
        db.exec.return_value.all.return_value = [task]
        result = focus_sessions.record_focus(db, 7, self.payload())
        self.assertEqual(result["seconds"], 1500)
        self.assertEqual(task.tracked_minutes, 35)
        db.commit.assert_called_once()

    def test_identical_retry_does_not_increment(self):
        dto = self.payload()
        db = MagicMock()
        db.get.return_value = SimpleNamespace(
            intervals=[[1000, 2500]], task_ids=[1], completed=False,
            planned_seconds=3000, ended_at=2500,
        )
        self.assertEqual(focus_sessions.record_focus(db, 7, dto)["seconds"], 1500)
        db.add.assert_not_called()
        db.commit.assert_not_called()

    def test_completed_cycle_increments_metric_once_in_session_transaction(self):
        db = MagicMock()
        db.get.return_value = None
        metrics = SimpleNamespace(total_pomodoro_cycles=4)
        dto = self.payload(
            ended_at=4000, completed=True, intervals=[(1000, 4000)], task_ids=[]
        )
        with patch.object(focus_sessions.core, "_get_or_create_user_metrics",
                          return_value=metrics) as get_metrics, \
             patch.object(focus_sessions, "_evaluate_completed_cycle") as evaluate:
            result = focus_sessions.record_focus(db, 7, dto)
            get_metrics.assert_called_once_with(db, 7, commit=False)
            self.assertEqual(metrics.total_pomodoro_cycles, 5)
            db.add.assert_any_call(metrics)
            db.commit.assert_called_once()
            evaluate.assert_called_once_with(db, 7)
            self.assertEqual(result["seconds"], 3000)

    def test_interrupted_session_does_not_increment_cycle_metric(self):
        db = MagicMock()
        db.get.return_value = None
        with patch.object(focus_sessions.core, "_get_or_create_user_metrics") as get_metrics, \
             patch.object(focus_sessions, "_evaluate_completed_cycle") as evaluate:
            focus_sessions.record_focus(db, 7, self.payload(task_ids=[]))
            get_metrics.assert_not_called()
            evaluate.assert_not_called()
            db.commit.assert_called_once()

    def test_completed_cycle_retry_only_reevaluates_awards(self):
        db = MagicMock()
        db.get.return_value = SimpleNamespace(
            intervals=[[1000, 4000]], task_ids=[], completed=True,
            planned_seconds=3000, ended_at=4000,
        )
        dto = self.payload(
            ended_at=4000, completed=True, intervals=[(1000, 4000)], task_ids=[]
        )
        with patch.object(focus_sessions.core, "_get_or_create_user_metrics") as get_metrics, \
             patch.object(focus_sessions, "_evaluate_completed_cycle") as evaluate:
            self.assertEqual(focus_sessions.record_focus(db, 7, dto)["seconds"], 3000)
            get_metrics.assert_not_called()
            db.add.assert_not_called()
            db.commit.assert_not_called()
            evaluate.assert_called_once_with(db, 7)

    def test_conflicting_retry_returns_409(self):
        db = MagicMock()
        db.get.return_value = SimpleNamespace(
            intervals=[[1000, 2500]], task_ids=[1], completed=False,
            planned_seconds=3000, ended_at=2499,
        )
        with self.assertRaises(HTTPException) as error:
            focus_sessions.record_focus(db, 7, self.payload())
        self.assertEqual(error.exception.status_code, 409)
        db.commit.assert_not_called()

    def test_failed_commit_does_not_evaluate_badges(self):
        db = MagicMock()
        db.get.return_value = None
        db.exec.return_value.all.return_value = []
        db.commit.side_effect = RuntimeError("Database unavailable")
        with patch.object(focus_sessions.core, "_get_or_create_user_metrics",
                          return_value=SimpleNamespace(total_pomodoro_cycles=0)), \
             patch.object(focus_sessions, "_evaluate_completed_cycle") as evaluate:
            with self.assertRaises(RuntimeError):
                focus_sessions.record_focus(db, 7, self.payload(
                    ended_at=4000, completed=True, intervals=[(1000, 4000)], task_ids=[]))
            evaluate.assert_not_called()


if __name__ == "__main__":
    unittest.main()
