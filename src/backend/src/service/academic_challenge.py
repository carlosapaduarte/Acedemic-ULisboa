from datetime import datetime
from typing import Any, Dict, Optional
from sqlmodel import Session, select
from repository.sql.models.database import get_session
from fastapi import Depends, HTTPException
from repository.sql.models.models import BatchModel, ChallengeModel

from repository.sql.academic_challenge.repo_sql import AcademicChallengeSqlRepo
from service.gamification import core as gamification_service

academic_challenge_repo = AcademicChallengeSqlRepo()

# Keep in sync with reflection_prompt entries in both dashboard translations.
REFLECTION_CHALLENGES = {
    1: {0, 1, 3, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 19, 20},
    2: {0, 2, 3, 5, 6, 7, 10, 11, 12, 13, 15, 16, 17, 18, 19, 20},
    3: set(),
}

def update_reflection(db: Session, user_id: int, batch_id: int, batch_day_id: int, challenge_id: int, answer: str | None):
    result = db.exec(
        select(ChallengeModel, BatchModel.level)
        .join(BatchModel, (BatchModel.id == ChallengeModel.batch_id) & (BatchModel.user_id == ChallengeModel.user_id))
        .where(
            ChallengeModel.user_id == user_id,
            ChallengeModel.batch_id == batch_id,
            ChallengeModel.batch_day_id == batch_day_id,
            ChallengeModel.id == challenge_id,
        )
    ).first()
    if result is None:
        raise HTTPException(status_code=404, detail="Challenge not found")
    challenge, level = result
    if challenge_id not in REFLECTION_CHALLENGES.get(level, set()):
        raise HTTPException(status_code=422, detail="This challenge does not support a reflection")
    if challenge.completion_date is None:
        raise HTTPException(status_code=409, detail="Challenge must be completed first")
    challenge.user_answer = answer if answer and answer.strip() else None
    db.add(challenge)
    db.commit()

def create_batch(user_id: int, level: int, challenge_ids: list[int] | list[list[int]]) -> int:
    return academic_challenge_repo.create_new_batch(user_id, level, challenge_ids)

def change_challenge_level(db: Session, user_id: int, level: int) -> int:
    # Lock the shared user before inserting rows that reference it.
    gamification_service.get_user_metrics(db, user_id, for_update=True)
    latest_batch = db.exec(
        select(BatchModel).where(BatchModel.user_id == user_id)
        .order_by(BatchModel.start_date.desc())
    ).first()
    if latest_batch and latest_batch.level == level:
        raise HTTPException(status_code=409, detail="This challenge level is already active")
    challenge_ids = (
        [list(range(min(day + 1, 5))) for day in range(21)]
        if level == 3 else list(range(21))
    )
    batch_id = academic_challenge_repo.create_new_batch(
        user_id, level, challenge_ids, db=db
    )
    gamification_service.set_user_challenge_level(
        db, user_id, level, commit=False
    )
    db.commit()
    return batch_id

def edit_day_notes(user_id: int, batch_id: int, batch_day_id: int, notes: str, date: datetime):
    academic_challenge_repo.edit_day_notes(
        user_id=user_id,
        batch_id=batch_id,
        batch_day_id=batch_day_id,
        notes=notes,
        date=date)

def complete_challenge(
    user_id: int, 
    batch_id: int, 
    batch_day_id: int, 
    challenge_id: int, 
    completion_date: datetime,
    db: Session,
    user_answer: Optional[str] = None
) -> Dict[str, Any]:
    latest_batch = db.exec(
        select(BatchModel).where(BatchModel.user_id == user_id)
        .order_by(BatchModel.start_date.desc())
    ).first()
    if latest_batch is None or latest_batch.id != batch_id:
        raise HTTPException(status_code=409, detail="This challenge program is no longer active")
    # marca o desafio como completo
    ranks_before = gamification_service.get_completed_level_ranks(db, user_id, app_scope="academic_challenge")
    newly_completed = academic_challenge_repo.complete_challenge(
        user_id=user_id, batch_id=batch_id, batch_day_id=batch_day_id, 
        challenge_id=challenge_id, completion_date=completion_date,
        user_answer=user_answer
    )
    if not newly_completed:
        # Already completed: do not count it twice in metrics/badges.
        return {"newly_awarded_badges": [], "completed_level_rank": None}
    
    newly_awarded_badges = gamification_service.update_challenge_completion_metrics(db, user_id)
    ranks_after = gamification_service.get_completed_level_ranks(db, user_id, app_scope="academic_challenge")
    newly_completed_ranks = ranks_after.difference(ranks_before)
    
    completed_level_rank = None
    
    if newly_completed_ranks:
        completed_level_rank = newly_completed_ranks.pop()
        print(f"Nível {completed_level_rank} COMPLETADO A 100%")


    return {
        "newly_awarded_badges": newly_awarded_badges,
        "completed_level_rank": completed_level_rank
    }
