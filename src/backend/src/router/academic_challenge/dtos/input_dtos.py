from pydantic import BaseModel, Field, StrictBool, field_validator
from typing import Optional


class CreateBatchInputDto(BaseModel):
    level: int
    challengeIds: list[int] | list[list[int]]


class SetLevelInputDto(BaseModel):
    user_id: int
    batch: int
    level: int


class SetShareProgressPreferenceDto(BaseModel):
    shareProgress: bool


class NewUserNoteDto(BaseModel):
    notes: str = Field(max_length=500)


class ChallengeCompletedDto(BaseModel):
    challengeId: int
    user_answer: Optional[str] = None

class ChallengeReflectionDto(BaseModel):
    user_answer: Optional[str] = Field(max_length=300)

# DOCUMENTAÇÃO: Classe para receber o novo nível vindo das definições
class UpdateChallengeLevelDto(BaseModel):
    level: int = Field(ge=1, le=3)
    confirmed: StrictBool

    @field_validator("confirmed")
    @classmethod
    def validate_confirmed(cls, value: bool) -> bool:
        if not value:
            raise ValueError("Confirmation is required to start a new program")
        return value
