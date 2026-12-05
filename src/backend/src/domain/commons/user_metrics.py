from datetime import date, datetime
from typing import TYPE_CHECKING, Optional

from pydantic import BaseModel, Field

if TYPE_CHECKING:
    from repository.sql.models.models import UserModel


class UserMetrics(BaseModel):
    user_id: int
    login_streak: int
    last_login_at: Optional[datetime]
    completed_challenges: list[str] = Field(default_factory=list)
    completed_challenges_count: int
    current_challenge_level: Optional[int]
    challenge_completion_streak: int
    last_challenge_completion_date: Optional[date]
    challenges_completed_in_current_level: int
    study_sessions_completed: int
    total_points: int
    total_pomodoro_cycles: int

    @classmethod
    def from_user(cls, user: "UserModel") -> "UserMetrics":
        return cls(
            user_id=user.id,
            login_streak=user.login_streak,
            last_login_at=user.last_login_at,
            completed_challenges=list(user.completed_challenges),
            completed_challenges_count=user.completed_challenges_count,
            current_challenge_level=user.current_challenge_level,
            challenge_completion_streak=user.challenge_completion_streak,
            last_challenge_completion_date=user.last_challenge_completion_date,
            challenges_completed_in_current_level=user.challenges_completed_in_current_level,
            study_sessions_completed=user.study_sessions_completed,
            total_points=user.total_points,
            total_pomodoro_cycles=user.total_pomodoro_cycles,
        )
