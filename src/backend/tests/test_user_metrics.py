import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from sqlalchemy.dialects import postgresql
from sqlmodel import SQLModel
from domain.commons.user_metrics import UserMetrics
from exception import NotFoundException
from repository.sql.commons.repo_sql import CommonsSqlRepo
from repository.sql.models.models import UserModel
from router.commons.dtos.input_dtos import CreateUserInputDto
from router.commons.dtos.output_dtos import UserOutputDto
from router.gamification.badges import complete_pomodoro_cycle, get_my_metrics
from service.common import common
from service.gamification import core


def make_user(**overrides):
    return UserModel(
        **(dict(id=7, username="metrics-test", hashed_password="test-only-hash",
                avatar_filename=None, share_progress=False,
                receive_st_app_notifications=False, study_session_time=None)
           | overrides)
    )


class UserMetricsTests(unittest.TestCase):
    def test_metrics_are_columns_not_an_orm_relationship_or_table(self):
        self.assertNotIn("user_metrics", SQLModel.metadata.tables)
        self.assertNotIn("metrics", UserModel.__mapper__.relationships)
        fields = set(UserMetrics.model_fields) - {"user_id"}
        self.assertTrue(fields.issubset(UserModel.__table__.columns.keys()))
        for field in fields - {
            "last_login_at", "current_challenge_level", "last_challenge_completion_date"
        }:
            self.assertFalse(UserModel.__table__.columns[field].nullable)

    def test_new_accounts_have_independent_metric_defaults(self):
        first, second = make_user(), make_user(id=8)
        self.assertEqual(first.total_pomodoro_cycles, 0)
        self.assertEqual(first.total_points, 0)
        self.assertIsNone(first.current_challenge_level)
        first.completed_challenges.append("study")
        self.assertEqual(second.completed_challenges, [])

    def test_projection_and_api_preserve_shape_without_private_fields(self):
        user = make_user(current_challenge_level=2, total_pomodoro_cycles=9,
                         completed_challenges=["study"])
        metrics = UserMetrics.from_user(user)
        metrics.completed_challenges.append("another")
        self.assertEqual(user.completed_challenges, ["study"])
        db = MagicMock()
        with patch.object(core, "get_user_metrics", return_value=user):
            response = get_my_metrics(7, db).model_dump()
        self.assertEqual(set(response), {
            "user_id", "login_streak", "last_login_at", "completed_challenges",
            "completed_challenges_count", "challenge_completion_streak",
            "current_challenge_level", "challenges_completed_in_current_level",
            "study_sessions_completed", "total_points", "total_pomodoro_cycles",
        })
        self.assertEqual(response["user_id"], 7)
        self.assertEqual(response["total_pomodoro_cycles"], 9)
        self.assertNotIn("hashed_password", metrics.model_dump())
        self.assertNotIn("username", metrics.model_dump())
        domain_user = CommonsSqlRepo.from_user_model(user)
        self.assertIsInstance(domain_user.metrics, UserMetrics)
        self.assertEqual(UserOutputDto.fromUser(domain_user).currentChallengeLevel, 2)

    def test_metric_lookup_never_creates_or_commits_and_raises_for_missing_user(self):
        db = MagicMock()
        user = make_user()
        db.exec.return_value.first.return_value = user
        self.assertIs(core.get_user_metrics(db, 7), user)
        db.add.assert_not_called()
        db.commit.assert_not_called()
        db.exec.return_value.first.return_value = None
        with self.assertRaises(NotFoundException):
            core.get_user_metrics(db, 8)

    def test_updates_lock_and_refresh_cached_user_before_incrementing(self):
        db = MagicMock()
        db.exec.return_value.first.return_value = make_user()
        core.get_user_metrics(db, 7, for_update=True)
        statement = db.exec.call_args.args[0]
        self.assertIn("FOR UPDATE", str(statement.compile(dialect=postgresql.dialect())))
        self.assertTrue(statement.get_execution_options()["populate_existing"])
        db.commit.assert_not_called()

    def test_login_and_legacy_pomodoro_write_the_user_row(self):
        user = make_user(login_streak=3, total_pomodoro_cycles=9,
                         last_login_at=datetime.now(timezone.utc) - timedelta(days=1))
        db = MagicMock()
        with patch.object(core, "get_user_metrics", return_value=user) as get_metrics, \
             patch.object(core, "evaluate_and_award_badges", return_value=([], set())):
            core.update_login_streak(db, 7)
            self.assertEqual(user.login_streak, 4)
            core.update_login_streak(db, 7)
            self.assertEqual(user.login_streak, 4)
            result = complete_pomodoro_cycle(7, db)
            self.assertEqual(result["total_pomodoro_cycles"], 10)
            self.assertEqual(result["newly_awarded_badges"], [])
            self.assertIn(unittest.mock.call(db, 7, for_update=True), get_metrics.call_args_list)
        db.add.assert_any_call(user)
        self.assertEqual(db.commit.call_count, 3)

    def test_signup_service_used_by_normal_and_dev_login_keeps_defaults(self):
        user = make_user()
        db = MagicMock()
        with patch.object(CommonsSqlRepo, "exists_user_by_username", return_value=False), \
             patch.object(CommonsSqlRepo, "create_user", return_value=user), \
             patch.object(CommonsSqlRepo, "get_user_by_id",
                          return_value=CommonsSqlRepo.from_user_model(user)), \
             patch.object(common, "get_password_hash", return_value="test-only-hash"), \
             patch.object(common, "ensure_predefined_user_tags"):
            result = common.create_user(
                db, CreateUserInputDto(username="metrics-test", password="test-only-password")
            )
        self.assertEqual(result.metrics.total_pomodoro_cycles, 0)
        self.assertEqual(result.metrics.completed_challenges, [])

    def test_normal_and_saml_repositories_initialize_metrics_with_user(self):
        for create in (
            lambda db: CommonsSqlRepo.create_user(db, "metrics-test", "test-only-hash"),
            lambda db: CommonsSqlRepo.create_user_from_saml(
                db, "metrics-test", "test-fenix-id", None
            ),
        ):
            with self.subTest(create=create):
                db = MagicMock()
                db.exec.return_value.first.return_value = None
                user = create(db)
                self.assertEqual(user.completed_challenges_count, 0)
                self.assertEqual(user.total_pomodoro_cycles, 0)
                self.assertEqual(user.completed_challenges, [])
                self.assertIsNone(user.current_challenge_level)
                db.add.assert_called_once_with(user)
                db.commit.assert_called_once()


if __name__ == "__main__":
    unittest.main()
