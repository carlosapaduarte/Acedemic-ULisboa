import os
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from domain.study_tracker import SlotToWork, Task
from exception import InvalidDate
from router.study_tracker.dtos.input_dtos import CreateTaskInputDto, SlotToWorkInputDto
from service import study_tracker


class TaskWorkSessionDateTests(unittest.TestCase):
    def test_past_and_future_sessions_create_planned_calendar_events(self):
        now = datetime.now().replace(second=0, microsecond=0)
        starts = [
            now - timedelta(days=2),
            now.replace(hour=0, minute=0),
            now + timedelta(days=2),
        ]
        inputs = [
            SlotToWorkInputDto(startTime=start.timestamp(), endTime=(start + timedelta(minutes=1)).timestamp())
            for start in starts
        ]
        dto = CreateTaskInputDto(
            title="Study", priority="low", tags=[], status="not_completed",
            subTasks=[], slotsToWork=inputs,
        )
        task = Task.from_create_task_input_dto(dto)
        slots = SlotToWork.from_slot_to_work_input_dto(inputs)

        with patch.object(study_tracker, "study_tracker_repo") as repo:
            repo.create_task.return_value = 42
            repo.get_not_available_schedule_blocks.return_value = []
            self.assertEqual(study_tracker.create_task(7, task, slots), 42)

            self.assertEqual(task.planned_minutes, 3)
            self.assertEqual(task.tracked_minutes, 0)
            self.assertEqual(repo.create_event.call_count, 3)
            for call, start in zip(repo.create_event.call_args_list, starts):
                user_id, event = call.args
                self.assertEqual(user_id, 7)
                self.assertEqual(event.task_id, 42)
                self.assertEqual(event.date.start_date, start)
                self.assertEqual(event.date.end_date, start + timedelta(minutes=1))

    def test_invalid_session_range_is_rejected(self):
        now = datetime.now()
        task = Task(None, "Study", "", None, "low", [], [])
        slot = SlotToWork(now, now)
        with patch.object(study_tracker, "study_tracker_repo") as repo:
            repo.get_not_available_schedule_blocks.return_value = []
            with self.assertRaises(InvalidDate):
                study_tracker.create_event_from_task(7, task, slot, 42)
            repo.create_event.assert_not_called()


if __name__ == "__main__":
    unittest.main()
