import unittest
from datetime import datetime, timezone

from service.focus_time import weekly_seconds


def stamp(value):
    return datetime.fromisoformat(value).timestamp()


class FocusTimeTests(unittest.TestCase):
    def test_partial_session_and_pauses(self):
        start = stamp("2026-11-30T10:00:00+00:00")
        result = weekly_seconds([[start, start + 600], [start + 1200, start + 2100]], "UTC")
        self.assertEqual(result, {(2026, 49): 1500})

    def test_iso_new_year_and_half_open_boundary(self):
        result = weekly_seconds([[
            stamp("2021-01-03T23:30:00+00:00"),
            stamp("2021-01-04T00:30:00+00:00"),
        ]], "UTC")
        self.assertEqual(result, {(2020, 53): 1800, (2021, 1): 1800})

    def test_lisbon_summer_week_boundary_is_not_utc_monday(self):
        result = weekly_seconds([[
            stamp("2026-06-07T22:30:00+00:00"),
            stamp("2026-06-07T23:30:00+00:00"),
        ]], "Europe/Lisbon")
        self.assertEqual(result, {(2026, 23): 1800, (2026, 24): 1800})

    def test_dst_week_elapsed_seconds(self):
        start = stamp("2026-03-23T00:00:00+00:00")
        end = stamp("2026-03-29T23:00:00+00:00")
        self.assertEqual(weekly_seconds([[start, end]], "Europe/Lisbon"), {(2026, 13): 167 * 3600})

    def test_zero_duration_has_no_bucket(self):
        self.assertEqual(weekly_seconds([[1000, 1000]], "UTC"), {})


if __name__ == "__main__":
    unittest.main()
