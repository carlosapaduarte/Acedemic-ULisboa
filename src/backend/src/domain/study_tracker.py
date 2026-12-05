from datetime import datetime, date
from enum import Enum
from typing import Optional
from repository.sql.models.models import STArchiveModel, STCurricularUnitModel, STEventModel, STFileModel, STGradeModel, WeekStudyTimeModel
from router.study_tracker.dtos.input_dtos import CreateTaskInputDto, SlotToWorkInputDto

class Priority(Enum):
    NONE = 0
    LOW = 1
    MEDIUM = 2
    HIGH = 3

    @staticmethod
    def from_str(priority: str | None) -> 'Priority':
        if priority is None:
            return Priority.NONE
        if priority == "low":
            return Priority.LOW
        if priority == "medium":
            return Priority.MEDIUM
        if priority == "high":
            return Priority.HIGH
        return Priority.LOW

class SlotToWork():
    def __init__(
        self,
        start_time: datetime,
        end_time: datetime
    ) -> None:
        self.start_time = start_time
        self.end_time = end_time

    @staticmethod
    def from_slot_to_work_input_dto(slots_dto: list[SlotToWorkInputDto]) -> 'list[SlotToWork]':
        slots: list[SlotToWork] = []
        for slot_dto in slots_dto:
            slots.append(SlotToWork(
                start_time=datetime.fromtimestamp(slot_dto.startTime),
                end_time=datetime.fromtimestamp(slot_dto.endTime)
            ))
        return slots

class Task():
    def __init__(
            self,
            id: int | None,
            title: str,
            description: str,
            deadline: datetime | None,
            priority: str | None,
            tags: list[str],
            sub_tasks: list['Task'],
            is_micro_task: bool = False,
            status: str="not_completed",
            completed_at: datetime | None = None,
            parent_task_id: int | None = None,
            planned_minutes: int = 0,
            tracked_minutes: int = 0 
    ) -> None:
        self.id=id
        self.title=title
        self.description=description
        self.deadline=deadline
        self.priority=priority
        self.tags=tags
        self.sub_tasks=sub_tasks
        self.status=status
        self.is_micro_task = is_micro_task
        self.completed_at = completed_at
        self.parent_task_id = parent_task_id
        self.planned_minutes = planned_minutes
        self.tracked_minutes = tracked_minutes

    @staticmethod
    def from_create_task_input_dto(task_dto: CreateTaskInputDto) -> 'Task':
        sub_tasks: list['Task'] = []
        for sub_task in task_dto.subTasks:
            sub_tasks.append(Task.from_create_task_input_dto(sub_task))
            
        planned = 0
        if task_dto.slotsToWork:
            for slot in task_dto.slotsToWork:
                planned += int((slot.endTime - slot.startTime) / 60)

        return Task(
            id=None,
            title=task_dto.title,
            description=task_dto.description if task_dto.description is not None else "",
            deadline=datetime.fromtimestamp(task_dto.deadline) if task_dto.deadline is not None else None,
            priority=task_dto.priority,
            tags=task_dto.tags,
            status=task_dto.status,
            sub_tasks=sub_tasks,
            is_micro_task=task_dto.is_micro_task,
            parent_task_id=task_dto.parent_task_id,
            planned_minutes=planned,
            tracked_minutes=0
        )
    
class UnavailableScheduleBlock():
    def __init__(self, week_day: int, start_hour: int, duration: int):
        self.week_day=week_day
        self.start_hour=start_hour
        self.duration=duration

class DateInterval():
    def __init__(self, start_date: datetime, end_date: datetime):
         self.start_date=start_date
         self.end_date=end_date

    def collides_with_unavailable_block(self, block: UnavailableScheduleBlock):
        block_start_hour = block.start_hour
        block_end_hour = block.start_hour + block.duration
        event_start_hour = self.start_date.time().hour
        event_end_hour = self.end_date.time().hour

        if event_start_hour < block_start_hour:
            if event_end_hour <= block_start_hour:
                return False
            return True
        if  event_start_hour == block_start_hour:
            return True
        if event_start_hour > block_start_hour and event_start_hour < block_end_hour:
            return True

        return False

"""
class ScheduleBlock():
    def __init__(self, title: str, date: DateInterval):
        self.title=title
        self.date=date
        
    @staticmethod
    def fromCreateScheduleBlockInputDto(dto: CreateScheduleBlockInputDto) -> 'ScheduleBlock':
        return ScheduleBlock(
            title=dto.title,
            date=DateInterval(
                start_date=datetime.fromtimestamp(dto.startDate),
                end_date=datetime.fromtimestamp(dto.endDate)
            )
        )
"""
class Event():
    def __init__(
        self, 
        id: int | None, 
        title: str, 
        date: DateInterval, 
        tags: list[any],
        every_week: bool, 
        every_day: bool, 
        color: Optional[str] = None,
        notes: str = "", 
        task_id: Optional[int] = None, 
        is_uc: bool = False,
        recurrence_start: Optional[datetime] = None,
        recurrence_end: Optional[datetime] = None,
        is_active: bool = True,
        parent_task_completed: bool = False,
    ) -> None:
        self.id = id
        self.title = title
        self.date = date
        self.tags = tags if tags is not None else []
        self.every_week = every_week
        self.every_day = every_day
        self.color = color
        self.notes = notes
        self.task_id = task_id
        self.is_uc = is_uc
        self.recurrence_start = recurrence_start
        self.recurrence_end = recurrence_end
        self.is_active = is_active
        self.parent_task_completed = parent_task_completed

    @staticmethod
    def from_STEventModel(
        events: list['STEventModel'],
        task_completed_by_id: dict[int, bool] | None = None,
    ) -> list['Event']:
        task_completed_by_id = task_completed_by_id or {}
        domain_events: list[Event] = []
        for event_model in events:
            
            tags_list = []
            
            if event_model.tags_associations:
                
                for assoc in event_model.tags_associations:
                    if assoc.tag_ref:
                        tag = assoc.tag_ref
                        
                        t_name = "N/A"
                        if hasattr(tag, 'name_pt') and tag.name_pt:
                            t_name = tag.name_pt
                        elif hasattr(tag, 'name_en') and tag.name_en:
                            t_name = tag.name_en
                        
                        tag_obj = {
                            "id": tag.id,
                            "name": t_name,
                            "color": getattr(tag, "color", None),
                            "name_pt": getattr(tag, "name_pt", None),
                            "name_en": getattr(tag, "name_en", None),
                            "is_uc": getattr(tag, "is_uc", False)
                        }

                        tags_list.append(tag_obj)

            domain_events.append(
                Event(
                    id=event_model.id,
                    title=event_model.title,
                    date=DateInterval(
                        start_date=event_model.start_date,
                        end_date=event_model.end_date
                    ),
                    tags=tags_list,
                    every_week=event_model.every_week,
                    every_day=event_model.every_day,
                    notes=event_model.notes,
                    color=event_model.color,
                    task_id=event_model.task_id,
                    is_uc=event_model.is_uc,
                    recurrence_start=event_model.recurrence_start,
                    recurrence_end=event_model.recurrence_end,
                    is_active=getattr(event_model, "is_active", True),
                    parent_task_completed=(
                        task_completed_by_id.get(event_model.task_id, False)
                        if event_model.task_id is not None
                        else False
                    ),
                )
            )

        return domain_events

class File():
    def __init__(self, id: int | None, name: str, text: str, file_type: str, archive_id: int | None):
        self.id = id
        self.name = name
        self.text = text
        self.file_type = file_type
        self.archive_id = archive_id

    @staticmethod
    def from_STFileModel(file_models: list[STFileModel]) -> list['File']:
        files: list[File] = []
        for file_model in file_models:
            files.append(File(
                id=file_model.id,
                name=file_model.name,
                text=file_model.text,
                file_type=file_model.file_type,
                archive_id=file_model.archive_id
            ))
        return files


class Archive():
    def __init__(self, id: int | None, name: str, files: list[File], sub_archives: list['Archive'], parent_archive_id: int | None):
        self.id = id
        self.name = name
        self.files = files
        self.sub_archives = sub_archives
        self.parent_archive_id = parent_archive_id

    @staticmethod
    def from_STArchiveModel(archive_models: list[STArchiveModel]) -> list['Archive']:
        archives: list[Archive] = []
        for archive_model in archive_models:
            archives.append(Archive(
                id=archive_model.id,
                name=archive_model.name,
                files=File.from_STFileModel(archive_model.files),
                # A função chama-se a si mesma para ler as subpastas infinitamente
                sub_archives=Archive.from_STArchiveModel(archive_model.sub_archives),
                parent_archive_id=archive_model.parent_archive_id
            ))
        return archives
    
class Grade():
    id: int | None
    name: str
    value: float | None
    weight: float
    is_locked: bool

    def __init__(self, id: int | None, name: str, value: float | None, weight: float, is_locked: bool = False) -> None:
        self.id = id
        self.name = name
        self.value = value
        self.weight = weight
        self.is_locked = is_locked

    @staticmethod
    def from_STGradeModel(grade_models: list[STGradeModel]) -> list['Grade']:
        grades: list[Grade] = []
        for grade_model in grade_models:
            grades.append(Grade(
                id=grade_model.id,
                name=grade_model.name or "Avaliação",
                value=grade_model.value,
                weight=grade_model.weight,
                is_locked=grade_model.is_locked
            ))
        return grades
    
class CurricularUnit():
    id: int | None
    name: str
    grades: list[Grade]
    ects: float = 6.0
    min_grade: float = 9.5
    target_grade: float | None = None

    def __init__(self, name: str, grades: list[Grade], ects: float = 6.0, min_grade: float = 9.5, target_grade: float | None = None, id: int | None = None, semester: int | None = None, academic_year: str | None = None) -> None:
        self.id = id
        self.name=name
        self.grades=grades
        self.ects=ects
        self.min_grade=min_grade
        self.target_grade=target_grade
        self.semester = semester
        self.academic_year = academic_year

    @staticmethod
    def from_STCurricularUnitModel(cu_models: list[STCurricularUnitModel]) -> list['CurricularUnit']:
        curricular_units: list[CurricularUnit] = []
        for cu_model in cu_models:
            curricular_units.append(CurricularUnit(
                id=cu_model.id,
                name=cu_model.name,
                grades=Grade.from_STGradeModel(cu_model.grades),
                ects=cu_model.ects,
                min_grade=cu_model.min_grade,
                target_grade=cu_model.target_grade,
                semester=cu_model.semester,
                academic_year=cu_model.academic_year,
            ))

        return curricular_units
    
class DailyEnergyStatus():
    date_: date
    time_of_day: str
    level: int
    
    def __init__(self, date: date, time_of_day: str, level: int) -> None:
        self.date_=date
        self.time_of_day=time_of_day
        self.level=level

class WeekAndYear():
    year: int
    week: int

    def __init__(self, year: int, week: int) -> None:
        self.year=year
        self.week=week

class WeekTimeStudy():
    week_and_year: WeekAndYear
    total: int
    average_by_session: float
    n_of_sessions: int
    target: int | None

    def __init__(
        self,
        week_and_year: WeekAndYear,
        total: int,
        average_by_session: float,
        n_of_sessions: int,
        target: int | None
    ) -> None:
        self.week_and_year=week_and_year
        self.total=total
        self.average_by_session=average_by_session
        self.n_of_sessions=n_of_sessions
        self.target=target

    @staticmethod
    def from_STCurricularUnitModel(models: list[WeekStudyTimeModel]) -> list['WeekTimeStudy']:
        curricular_units: list[WeekTimeStudy] = []
        for model in models:
            curricular_units.append(WeekTimeStudy(
                week_and_year=WeekAndYear(
                    year=model.year,
                    week=model.week
                ),
                total=model.total,
                average_by_session=model.average_by_session,
                n_of_sessions=model.n_of_sessions,
                target=None
            ))

        return curricular_units

def verify_time_of_day(time_of_day: str) -> bool:
    print(time_of_day)
    return time_of_day.lower() == "morning" or time_of_day.lower() == "afternoon" or time_of_day.lower() == "night"

class MoodLog:
    def __init__(
        self, 
        id: int, 
        user_id: int, 
        value: int, 
        label: str, 
        emotions: list[str], 
        impacts: list[str], 
        date_log: datetime
    ):
        self.id = id
        self.user_id = user_id
        self.value = value
        self.label = label
        self.emotions = emotions
        self.impacts = impacts
        self.date_log = date_log
