from datetime import datetime
from typing import Annotated, List

from fastapi import APIRouter, Depends, Response
from service.gamification import core as gamification_service
from router.academic_challenge.dtos.input_dtos import CreateBatchInputDto, ChallengeCompletedDto, ChallengeReflectionDto, NewUserNoteDto, UpdateChallengeLevelDto
from router.commons.common import get_current_user_id
from router.commons.dtos.gamification_dtos import BadgeResponse, ChallengeCompletionResponse
from service import academic_challenge as academic_challenge_service
from sqlmodel import Session
from repository.sql.models.database import get_session as get_db_session


router = APIRouter(
    prefix="/academic-challenge",
)


@router.post("/users/me/batches")
def create_batch(
        user_id: Annotated[int, Depends(get_current_user_id)],
        input_dto: CreateBatchInputDto,
        db: Session = Depends(get_db_session)
):
        # Ação 1: Criar o registo histórico do batch (como já fazia)
    batch_id = academic_challenge_service.create_batch(
        user_id, input_dto.level, input_dto.challengeIds
    )

    # Ação 2: Guardar o nível no "estado atual" do utilizador para a gamificação
    gamification_service.set_user_challenge_level(
        db=db, user_id=user_id, level=input_dto.level
    )
    
    #return academic_challenge_service.create_batch(user_id, input_dto.level, input_dto.challengeIds)
    return {"batch_id": batch_id, "status": "success", "level_set": input_dto.level}


@router.post("/users/me/batches/{batch_id}/{batch_day_id}/notes")
def edit_day_note(
        user_id: Annotated[int, Depends(get_current_user_id)],
        batch_id: int,
        batch_day_id: int,
        input_dto: NewUserNoteDto
):
    academic_challenge_service.edit_day_notes(
        user_id=user_id,
        batch_id=batch_id,
        batch_day_id=batch_day_id,
        notes=input_dto.notes,
        date=datetime.now()
    )

@router.post("/users/me/batches/{batch_id}/{batch_day_id}/completed-challenges", response_model=ChallengeCompletionResponse)
def complete_challenge(
        user_id: Annotated[int, Depends(get_current_user_id)],
        batch_id: int,
        batch_day_id: int,
        input_dto: ChallengeCompletedDto,
        db: Session = Depends(get_db_session)
) -> ChallengeCompletionResponse:
    newly_awarded_badges = academic_challenge_service.complete_challenge(
        user_id=user_id,
        batch_id=batch_id,
        batch_day_id=batch_day_id,
        challenge_id=input_dto.challengeId,
        completion_date=datetime.now(),
        db=db,
        user_answer=input_dto.user_answer
    )
    return newly_awarded_badges

@router.put("/users/me/batches/{batch_id}/{batch_day_id}/challenges/{challenge_id}/reflection", status_code=204)
def update_challenge_reflection(
        user_id: Annotated[int, Depends(get_current_user_id)],
        batch_id: int,
        batch_day_id: int,
        challenge_id: int,
        input_dto: ChallengeReflectionDto,
        db: Session = Depends(get_db_session),
):
    academic_challenge_service.update_reflection(
        db, user_id, batch_id, batch_day_id, challenge_id, input_dto.user_answer
    )

@router.put("/users/me/level")
def update_challenge_level(
        user_id: Annotated[int, Depends(get_current_user_id)],
        input_dto: UpdateChallengeLevelDto,
        db: Session = Depends(get_db_session)
):
    batch_id = academic_challenge_service.change_challenge_level(
        db=db, user_id=user_id, level=input_dto.level
    )
    
    return {"status": "success", "level_updated_to": input_dto.level, "batch_id": batch_id}