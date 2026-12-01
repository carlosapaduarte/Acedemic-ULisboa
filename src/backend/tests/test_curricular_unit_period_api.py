import os
import unittest
from unittest.mock import patch

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from fastapi import FastAPI
from fastapi.testclient import TestClient
from domain.study_tracker import CurricularUnit
from router.study_tracker.study_tracker import router, get_current_user_id
from service import study_tracker


class CurricularUnitPeriodApiTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(router)
        app.dependency_overrides[get_current_user_id] = lambda: 7
        self.client = TestClient(app)
        self.path = "/study-tracker/users/me"
        self.addCleanup(self.client.close)

    def test_listing_accepts_a_period_and_returns_stable_ids(self):
        with patch.object(study_tracker, "get_curricular_units", return_value=[
            CurricularUnit("Math", [], id=42, semester=2, academic_year="2026/2027"),
        ]) as get:
            response = self.client.get(self.path + "/curricular-units", params={"semester": 2, "academic_year": "2026/2027"})
        self.assertEqual(response.status_code, 200)
        get.assert_called_once_with(7, 2, "2026/2027")
        self.assertEqual(response.json()[0]["id"], 42)
        self.assertEqual(response.json()[0]["semester"], 2)

    def test_invalid_or_partial_filter_does_not_query_repository(self):
        with patch.object(study_tracker, "get_curricular_units") as get:
            for params in (
                {"semester": 1},
                {"academic_year": "2026/2027"},
                {"semester": 3, "academic_year": "2026/2027"},
                {"semester": 1, "academic_year": "2026/2028"},
            ):
                self.assertEqual(self.client.get(self.path + "/curricular-units", params=params).status_code, 422)
            get.assert_not_called()

    def test_new_unit_requires_a_valid_period(self):
        with patch.object(study_tracker, "create_curricular_unit") as create:
            self.assertEqual(self.client.post(self.path + "/curricular-units", json={"name": "Math"}).status_code, 422)
            self.assertEqual(self.client.post(self.path + "/curricular-units", json={
                "name": "Math", "semester": 1, "academic_year": "2026/2028",
            }).status_code, 422)
            create.assert_not_called()
            response = self.client.post(self.path + "/curricular-units", json={
                "name": "Math", "semester": 1, "academic_year": "2026/2027",
            })
            self.assertEqual(response.status_code, 200)
            create.assert_called_once_with(7, "Math", 6.0, 9.5, 1, "2026/2027")

    def test_update_and_grade_routes_address_the_unit_by_id(self):
        with patch.object(study_tracker, "update_curricular_unit") as update:
            response = self.client.put(self.path + "/curricular-units/42", json={
                "name": "Math", "semester": 2, "academic_year": "2026/2027",
            })
            self.assertEqual(response.status_code, 200)
            self.assertEqual(update.call_args.kwargs["curricular_unit_id"], 42)
            self.assertEqual(update.call_args.kwargs["semester"], 2)
        with patch.object(study_tracker, "update_grade_value") as update_grade:
            response = self.client.put(self.path + "/curricular-units/42/grades/3", json={"value": 18})
            self.assertEqual(response.status_code, 200)
            update_grade.assert_called_once_with(7, 42, 3, 18)

    def test_saved_filter_is_validated_and_scoped_to_the_current_user(self):
        with patch.object(study_tracker, "update_academic_period") as update:
            self.assertEqual(self.client.put(self.path + "/academic-period", json={
                "semester": 2, "academic_year": "2026/2027",
            }).status_code, 200)
            update.assert_called_once_with(7, 2, "2026/2027")
        with patch.object(study_tracker, "get_academic_period", return_value={
            "semester": 2, "academic_year": "2026/2027",
        }):
            self.assertEqual(self.client.get(self.path + "/academic-period").json(), {
                "semester": 2, "academic_year": "2026/2027",
            })

    def test_invalid_legacy_preference_can_be_loaded_for_explicit_correction(self):
        legacy = {"semester": 1, "academic_year": "2026/2028"}
        with patch.object(study_tracker, "get_academic_period", return_value=legacy):
            response = self.client.get(self.path + "/academic-period")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), legacy)
        with patch.object(study_tracker, "update_academic_period") as update:
            self.assertEqual(self.client.put(self.path + "/academic-period", json=legacy).status_code, 422)
            update.assert_not_called()
