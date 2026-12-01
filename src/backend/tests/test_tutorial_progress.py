import os
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from fastapi import HTTPException
from router.commons.common import TUTORIAL_KEYS, mark_tutorial_seen, reset_tutorial
from router.commons.dtos.input_dtos import ResetTutorialInputDto, TutorialProgressInputDto


class TutorialProgressTests(unittest.TestCase):
    def test_reset_is_scoped_and_repeatable(self):
        for application in ("tracker", "challenge"):
            with self.subTest(application=application):
                original = [key for keys in TUTORIAL_KEYS.values() for key in keys]
                original.append("future_tutorial")
                user = SimpleNamespace(tutorial_progress=original)
                db = MagicMock()
                db.get.return_value = user
                dto = ResetTutorialInputDto(application=application)
                reset_tutorial(7, dto, db)
                expected = [
                    key for key in original if key not in TUTORIAL_KEYS[application]
                ]
                self.assertEqual(user.tutorial_progress, expected)
                reset_tutorial(7, dto, db)
                self.assertEqual(user.tutorial_progress, expected)
                db.delete.assert_not_called()

    def test_challenge_completion_is_saved_once(self):
        user = SimpleNamespace(tutorial_progress=["page_tasks"])
        db = MagicMock()
        db.get.return_value = user
        dto = TutorialProgressInputDto(tutorial_key="challenge_calendar")
        mark_tutorial_seen(7, dto, db)
        mark_tutorial_seen(7, dto, db)
        self.assertEqual(user.tutorial_progress, ["page_tasks", "challenge_calendar"])
        db.commit.assert_called_once()

    def test_all_challenge_tutorials_can_be_recorded(self):
        for key in TUTORIAL_KEYS["challenge"]:
            with self.subTest(key=key):
                user = SimpleNamespace(tutorial_progress=["page_tasks"])
                db = MagicMock()
                db.get.return_value = user
                mark_tutorial_seen(7, TutorialProgressInputDto(tutorial_key=key), db)
                self.assertEqual(user.tutorial_progress, ["page_tasks", key])

    def test_missing_user_returns_404(self):
        db = MagicMock()
        db.get.return_value = None
        with self.assertRaises(HTTPException) as error:
            reset_tutorial(7, ResetTutorialInputDto(application="tracker"), db)
        self.assertEqual(error.exception.status_code, 404)
        db.commit.assert_not_called()


if __name__ == "__main__":
    unittest.main()
