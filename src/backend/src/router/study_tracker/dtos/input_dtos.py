from dataclasses import Field
from typing import List, Optional
from pydantic import BaseModel, Field as PydanticField, model_validator
from uuid import UUID
from datetime import datetime, timezone
import math

class UpdateStudyTrackerReceiveNotificationsPrefInputDto(BaseModel):
    receive: bool

class UpdateStudyTrackerWeekPlanningDayInputDto(BaseModel):
    day: int
    hour: int

class CreateEventInputDto(BaseModel):
    startDate: float
    endDate: float
    title: str
    tags: Optional[List[str]] = None
    everyWeek: bool
    everyDay: bool = False
    notes: str | None
    color: str = "#3399FF"
    is_uc: bool = False
    recurrenceStart: Optional[float] = None
    recurrenceEnd: Optional[float] = None

class UpdateEventInputDto(BaseModel):
    startDate: float
    endDate: float
    title: str
    tags: list[str]
    everyWeek: bool
    everyDay: bool = False
    notes: Optional[str] = None
    color: str = None
    is_uc: bool = False
    recurrenceStart: Optional[float] = None
    recurrenceEnd: Optional[float] = None

class CreateScheduleNotAvailableBlockInputDto(BaseModel):
    weekDay: int
    startHour: int
    duration: int
    
"""
class CreateScheduleBlockInputDto(BaseModel):
    title: str
    startDate: float
    endDate: float
"""

class SlotToWorkInputDto(BaseModel):
    startTime: float
    endTime: float
    
class CreateTaskInputDto(BaseModel):
    title: str
    description: str | None = None
    deadline: float | None = None
    priority: str | None = None
    tags: list[str]
    status: str
    subTasks: list['CreateTaskInputDto']
    slotsToWork: list[SlotToWorkInputDto] | None = None
    is_micro_task: Optional[bool] = False
    parent_task_id: Optional[int] = None

class EditTaskInputDto(BaseModel):
    previous_task_name: str
    updated_task: CreateTaskInputDto
    
class UpdateTaskStatus(BaseModel):
    newStatus: str
    
class CreateArchiveInputDto(BaseModel):
    name: str
    parent_archive_id: Optional[int] = None

class UpdateArchiveInputDto(BaseModel):
    name: str
    
class CreateFileInputDto(BaseModel):
    name: str
    archive_id: Optional[int] = None
    file_type: str = "txt"
    text_content: str = ""
    
class UpdateFileInputDto(BaseModel):
    name: Optional[str] = None
    content: Optional[str] = None

class AcademicPeriodDto(BaseModel):
    semester: int | None = PydanticField(ge=1, le=2)
    academic_year: str | None = PydanticField(pattern=r"^[0-9]{4}/[0-9]{4}$")

    @model_validator(mode="after")
    def validate_period(self):
        if (self.semester is None) != (self.academic_year is None):
            raise ValueError("Semester and academic year must both be provided")
        if self.academic_year:
            first, second = map(int, self.academic_year.split("/"))
            if first < 1 or second != first + 1:
                raise ValueError("Academic year must contain consecutive positive years")
        return self


class CurricularUnitInputDto(AcademicPeriodDto):
    name: str = PydanticField(min_length=1)
    ects: float = PydanticField(default=6.0, gt=0, allow_inf_nan=False)
    min_grade: float = PydanticField(default=9.5, ge=0, le=20, allow_inf_nan=False)

    @model_validator(mode="after")
    def validate_name(self):
        if not self.name.strip():
            raise ValueError("Name must not be blank")
        self.name = self.name.strip()
        return self

class CreateCurricularUnitInputDto(CurricularUnitInputDto):
    semester: int = PydanticField(ge=1, le=2)
    academic_year: str = PydanticField(pattern=r"^[0-9]{4}/[0-9]{4}$")


class UpdateCurricularUnitInputDto(CurricularUnitInputDto):
    target_grade: Optional[float] = PydanticField(default=None, ge=0, le=20, allow_inf_nan=False)
     
class CreateGradeInputDto(BaseModel):
    name: str = PydanticField(min_length=1)
    value: float | None = PydanticField(default=None, ge=0, le=20, allow_inf_nan=False)
    weight: float = PydanticField(gt=0, le=100, allow_inf_nan=False)

    @model_validator(mode="after")
    def validate_name(self):
        if not self.name.strip():
            raise ValueError("Name must not be blank")
        self.name = self.name.strip()
        return self

class UpdateGradeValueDto(BaseModel):
    value: float | None = PydanticField(ge=0, le=20, allow_inf_nan=False)

class UpdateGradeLockDto(BaseModel):
    is_locked: bool

class CreateMoodLogInputDto(BaseModel):
    value: int          # Painel 1 (1-5)
    label: str          # Painel 1 (Texto)
    emotions: List[str] # Painel 2 (Tags)
    impacts: List[str]  # Painel 3 (Tags)
    date: float
    
class CreateDailyTags(BaseModel):
    tags: list[str]
    
class UpdateWeekStudyTime(BaseModel):
    year: int
    week: int
    time: int
    
class CreateTagInputDto(BaseModel):
    name_pt: Optional[str] = None
    name_en: Optional[str] = None
    color: Optional[str] = None
    is_uc: bool = False
    @model_validator(mode='before')
    @classmethod
    def check_at_least_one_name(cls, data: dict):
        # Valida se pelo menos um dos nomes foi fornecido
        if not data.get('name_pt') and not data.get('name_en'):
            raise ValueError('É necessário fornecer pelo menos um nome para a etiqueta (name_pt ou name_en).')
        return data

class UpdateTagInputDto(BaseModel):
    name_pt: Optional[str] = None
    name_en: Optional[str] = None
    color: Optional[str] = None

    @model_validator(mode='before')
    @classmethod
    def check_at_least_one_name(cls, data: dict):
        # Valida se pelo menos um dos nomes foi fornecido
        if not data.get('name_pt') and not data.get('name_en'):
            raise ValueError('É necessário fornecer pelo menos um nome para a etiqueta (name_pt ou name_en).')
        return data

class MarkTutorialAsSeenInputDto(BaseModel):
    tutorial_key: str

class TrackTimeInputDto(BaseModel):
    task_ids: list[int]
    minutes: int

class RecordFocusInputDto(BaseModel):
    id: UUID
    ended_at: float
    planned_seconds: int = PydanticField(gt=0)
    completed: bool
    intervals: list[tuple[float, float]] = PydanticField(max_length=1000)
    task_ids: list[int] = PydanticField(default_factory=list, max_length=1000)

    @model_validator(mode="after")
    def validate_intervals(self):
        now = datetime.now(timezone.utc).timestamp()
        if not math.isfinite(self.ended_at) or not 0 < self.ended_at <= now + 60:
            raise ValueError("Invalid session end")
        previous_end = 0
        total = 0
        for start, end in self.intervals:
            if not all(math.isfinite(value) for value in (start, end)):
                raise ValueError("Invalid focus interval")
            if start < previous_end or start <= 0 or end <= start or end > self.ended_at:
                raise ValueError("Focus intervals must be ordered and non-overlapping")
            previous_end = end
            total += end - start
        if total > self.planned_seconds + 0.01:
            raise ValueError("Focus exceeds the planned study phase")
        if self.completed and abs(total - self.planned_seconds) > 0.01:
            raise ValueError("An incomplete phase cannot count as a completed cycle")
        self.task_ids = sorted(set(self.task_ids))
        return self