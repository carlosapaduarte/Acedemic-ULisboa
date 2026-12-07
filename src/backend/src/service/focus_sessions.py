from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from fastapi import HTTPException
from sqlmodel import Session, select

from repository.sql.models.models import FocusSessionModel, STTaskModel, UserModel, WeekStudyTimeModel
from router.study_tracker.dtos.input_dtos import RecordFocusInputDto
from service.focus_time import weekly_seconds
from service.gamification import core


def _evaluate_completed_cycle(db: Session, user_id: int):
    _, codes = core.evaluate_and_award_badges(
        db, user_id, context={"action": "pomodoro_cycle_completed"}
    )
    core.evaluate_and_promote_leagues(db, user_id, codes)


def record_focus(db: Session, user_id: int, dto: RecordFocusInputDto):
    # Serialize writes per user so simultaneous retries cannot double count.
    user = db.exec(
        select(UserModel).where(UserModel.id == user_id)
        .with_for_update().execution_options(populate_existing=True)
    ).first()
    if user is None:
        raise HTTPException(404, "User not found")
    existing = db.get(FocusSessionModel, (user_id, str(dto.id)))
    intervals = [list(interval) for interval in dto.intervals]
    if existing:
        if (existing.intervals, existing.task_ids, existing.completed, existing.planned_seconds, existing.ended_at) != (
            intervals, dto.task_ids, dto.completed, dto.planned_seconds, dto.ended_at
        ):
            raise HTTPException(409, "Session identifier already used with different data")
        if existing.completed:
            _evaluate_completed_cycle(db, user_id)
        return {"seconds": sum(end - start for start, end in existing.intervals)}
    tasks = db.exec(
        select(STTaskModel).where(STTaskModel.user_id == user_id, STTaskModel.id.in_(dto.task_ids))
    ).all() if dto.task_ids else []
    # A task deleted during the session must not reject the focus time: the client
    # retries pending sessions in order, so a permanent error would block all later ones.
    seconds = sum(end - start for start, end in dto.intervals)
    db.add(FocusSessionModel(
        user_id=user_id, id=str(dto.id), ended_at=dto.ended_at,
        planned_seconds=dto.planned_seconds, completed=dto.completed,
        intervals=intervals, task_ids=dto.task_ids,
    ))
    for task in tasks:
        # The existing task schema stores integer minutes; focus retains seconds.
        task.tracked_minutes += int(seconds / 60)
        db.add(task)
    if dto.completed:
        user.total_pomodoro_cycles += 1
        db.add(user)
    db.commit()
    if dto.completed:
        _evaluate_completed_cycle(db, user_id)
    return {"seconds": seconds}


def focus_statistics(db: Session, user_id: int, time_zone: str):
    try:
        zone = ZoneInfo(time_zone)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(422, "Unknown time zone")
    records = {}

    def record(year, week):
        return records.setdefault((year, week), {
            "year": year, "week": week, "total": 0, "averageBySession": 0,
            "nOfSessions": 0, "completedCycles": 0, "target": None,
            "legacyMinutes": 0, "sessionSeconds": 0,
        })

    for legacy in db.exec(select(WeekStudyTimeModel).where(WeekStudyTimeModel.user_id == user_id)).all():
        item = record(legacy.year, legacy.week)
        item["legacyMinutes"] = legacy.total
    for session in db.exec(select(FocusSessionModel).where(FocusSessionModel.user_id == user_id)).all():
        for (year, week), seconds in weekly_seconds(session.intervals, time_zone).items():
            record(year, week)["total"] += seconds / 60
        total_seconds = sum(end - start for start, end in session.intervals)
        if total_seconds > 0:
            year, week, _ = datetime.fromtimestamp(session.ended_at, timezone.utc).astimezone(zone).isocalendar()
            item = record(year, week)
            item["sessionSeconds"] += total_seconds
            item["nOfSessions"] += 1
            item["completedCycles"] += int(session.completed)
    for item in records.values():
        if item["nOfSessions"]:
            item["averageBySession"] = item["sessionSeconds"] / 60 / item["nOfSessions"]
        del item["sessionSeconds"]
    return sorted(records.values(), key=lambda item: (item["year"], item["week"]))
