import json
import os
import unittest
from datetime import datetime, timezone
from pathlib import Path

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from fastapi import HTTPException
from pydantic import ValidationError
from sqlmodel import Session, SQLModel, create_engine

from repository.sql.models.models import BatchModel, ChallengeModel
from router.academic_challenge.dtos.input_dtos import ChallengeReflectionDto
from service.academic_challenge import REFLECTION_CHALLENGES, update_reflection


class ChallengeReflectionTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        SQLModel.metadata.create_all(
            self.engine, tables=[BatchModel.__table__, ChallengeModel.__table__]
        )
        self.db = Session(self.engine)
        self.completed_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
        self.db.add(BatchModel(id=10, user_id=7, start_date=self.completed_at, level=1))
        self.db.add(ChallengeModel(id=0, batch_day_id=1, batch_id=10, user_id=7, completion_date=self.completed_at, user_answer=None))
        self.db.add(ChallengeModel(id=2, batch_day_id=3, batch_id=10, user_id=7, completion_date=self.completed_at, user_answer=None))
        self.db.add(ChallengeModel(id=1, batch_day_id=2, batch_id=10, user_id=7, completion_date=None, user_answer=None))
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def challenge(self):
        return self.db.get(ChallengeModel, (0, 1, 10, 7))

    def test_add_edit_and_delete_preserve_completion(self):
        for answer, expected in [("First", "First"), ("Updated", "Updated"), (None, None), ("  ", None)]:
            with self.subTest(answer=answer):
                update_reflection(self.db, 7, 10, 1, 0, answer)
                self.db.refresh(self.challenge())
                self.assertEqual(self.challenge().user_answer, expected)
                self.assertEqual(self.challenge().completion_date, self.completed_at)

    def test_rejects_other_users_missing_unfinished_and_unsupported(self):
        for user, day, challenge, expected in [(8, 1, 0, 404), (7, 9, 0, 404), (7, 2, 1, 409), (7, 3, 2, 422)]:
            with self.subTest(user=user, day=day, challenge=challenge):
                with self.assertRaises(HTTPException) as error:
                    update_reflection(self.db, user, 10, day, challenge, "text")
                self.assertEqual(error.exception.status_code, expected)
        self.assertIsNone(self.challenge().user_answer)

    def test_answer_length_and_required_field(self):
        self.assertEqual(len(ChallengeReflectionDto(user_answer="x" * 300).user_answer), 300)
        for value in ({"user_answer": "x" * 301}, {}):
            with self.assertRaises(ValidationError):
                ChallengeReflectionDto(**value)

    def test_supported_challenges_match_both_translations(self):
        locales = Path(__file__).resolve().parents[2] / "frontend" / "acedemic-challenge" / "public" / "locales"
        for language in ("pt", "en"):
            data = json.loads((locales / language / "dashboard.json").read_text(encoding="utf-8"))
            for level, ids in REFLECTION_CHALLENGES.items():
                actual = {
                    int(key.removeprefix("challenge"))
                    for key, value in data.get(f"level{level}", {}).items()
                    if value.get("reflection_prompt")
                }
                self.assertEqual(ids, actual, (language, level))


if __name__ == "__main__":
    unittest.main()
