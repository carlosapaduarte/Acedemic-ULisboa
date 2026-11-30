import os
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from pydantic import ValidationError
from fastapi import HTTPException
from router.academic_challenge.dtos.input_dtos import UpdateChallengeLevelDto
from service import academic_challenge
from service.gamification import core


class ChallengeLevelChangeTests(unittest.TestCase):
    def test_confirmation_and_level_validation(self):
        self.assertIs(UpdateChallengeLevelDto(level=2, confirmed=True).confirmed, True)
        for data in (
            {"level": 2},
            {"level": 2, "confirmed": False},
            {"level": 2, "confirmed": "true"},
            {"level": 2, "confirmed": 1},
            {"level": 2, "confirmation": "change"},
            {"level": 0, "confirmed": True},
            {"level": 4, "confirmed": True},
        ):
            with self.assertRaises(ValidationError):
                UpdateChallengeLevelDto(**data)

    def test_new_program_shape_and_single_commit(self):
        for level in (1, 2, 3):
            with self.subTest(level=level):
                db = MagicMock()
                db.exec.return_value.first.return_value = SimpleNamespace(
                    level=2 if level == 1 else 1
                )
                with patch.object(
                    academic_challenge.gamification_service,
                    "get_user_metrics",
                ) as lock_user, patch.object(
                    academic_challenge.academic_challenge_repo,
                    "create_new_batch",
                    return_value=123,
                ) as create_batch, patch.object(
                    academic_challenge.gamification_service,
                    "set_user_challenge_level",
                ) as reset:
                    self.assertEqual(
                        academic_challenge.change_challenge_level(db, 7, level), 123
                    )
                    days = create_batch.call_args.args[2]
                    self.assertEqual(len(days), 21)
                    if level == 3:
                        self.assertEqual(
                            days, [list(range(min(day + 1, 5))) for day in range(21)]
                        )
                    else:
                        self.assertEqual(days, list(range(21)))
                    reset.assert_called_once_with(db, 7, level, commit=False)
                    lock_user.assert_called_once_with(db, 7, for_update=True)
                    db.commit.assert_called_once()
                    db.delete.assert_not_called()

    def test_same_level_does_not_restart(self):
        db = MagicMock()
        db.exec.return_value.first.return_value = SimpleNamespace(level=2)
        with patch.object(
            academic_challenge.gamification_service, "get_user_metrics"
        ), patch.object(
            academic_challenge.academic_challenge_repo, "create_new_batch"
        ) as create_batch:
            with self.assertRaises(HTTPException) as error:
                academic_challenge.change_challenge_level(db, 7, 2)
            self.assertEqual(error.exception.status_code, 409)
            create_batch.assert_not_called()
            db.commit.assert_not_called()

    def test_metric_failure_does_not_commit_program(self):
        db = MagicMock()
        db.exec.return_value.first.return_value = SimpleNamespace(level=1)
        with patch.object(
            academic_challenge.gamification_service, "get_user_metrics"
        ), patch.object(
            academic_challenge.academic_challenge_repo,
            "create_new_batch",
            return_value=123,
        ), patch.object(
            academic_challenge.gamification_service,
            "set_user_challenge_level",
            side_effect=RuntimeError("Failed to reset metrics"),
        ):
            with self.assertRaises(RuntimeError):
                academic_challenge.change_challenge_level(db, 7, 2)
            db.commit.assert_not_called()

    def test_program_counters_reset_but_lifetime_progress_is_preserved(self):
        metrics = SimpleNamespace(
            current_challenge_level=1,
            challenges_completed_in_current_level=12,
            challenge_completion_streak=7,
            last_challenge_completion_date="2026-11-30",
            completed_challenges_count=50,
            login_streak=9,
        )
        db = MagicMock()
        with patch.object(core, "get_user_metrics", return_value=metrics) as get_metrics:
            core.set_user_challenge_level(db, 7, 2, commit=False)
            get_metrics.assert_called_once_with(db, 7, for_update=True)
        self.assertEqual(metrics.current_challenge_level, 2)
        self.assertEqual(metrics.challenges_completed_in_current_level, 0)
        self.assertEqual(metrics.challenge_completion_streak, 0)
        self.assertIsNone(metrics.last_challenge_completion_date)
        self.assertEqual(metrics.completed_challenges_count, 50)
        self.assertEqual(metrics.login_streak, 9)
        db.delete.assert_not_called()
        db.commit.assert_not_called()

    def test_historical_program_cannot_increment_new_program_progress(self):
        db = MagicMock()
        db.exec.return_value.first.return_value = SimpleNamespace(id=123)
        with patch.object(
            academic_challenge.academic_challenge_repo, "complete_challenge"
        ) as complete:
            with self.assertRaises(HTTPException) as error:
                academic_challenge.complete_challenge(
                    7, 100, 1, 0, None, db
                )
            self.assertEqual(error.exception.status_code, 409)
            complete.assert_not_called()


if __name__ == "__main__":
    unittest.main()
