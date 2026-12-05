from typing import List, Optional, Any
from pydantic import BaseModel

from domain.study_tracker import Archive, CurricularUnit, DailyEnergyStatus, Event, File, Grade, Task, WeekTimeStudy
from utils import get_datetime_utc, get_datetime_utc_from_date
from datetime import date

class DailyTasksProgressOutputDto(BaseModel):
    date_: int
    progress: float
    
    @staticmethod
    def from_domain(domain: list[tuple[date, float]]) -> list['DailyTasksProgressOutputDto']:
        progress_by_day: list['DailyTasksProgressOutputDto'] = []
        for (task_date, progress) in domain:
            progress_by_day.append(
                DailyTasksProgressOutputDto(
                    date_=get_datetime_utc_from_date(task_date),
                    progress=progress
                )
            )
        return progress_by_day

class UserTaskOutputDto(BaseModel):
    id: int
    title: str
    description: str
    deadline: float | None
    priority: str | None
    tags: list[str]
    status: str
    is_micro_task: bool
    completed_at: float | None = None
    subTasks: list['UserTaskOutputDto']
    planned_minutes: int = 0
    tracked_minutes: int = 0
    
    @staticmethod
    def from_Tasks(tasks: list[Task]) -> list['UserTaskOutputDto']:
        task_dtos: list['UserTaskOutputDto'] = []
        for task in tasks:
            task_dtos.append(UserTaskOutputDto.from_Task(task))
        return task_dtos
        
    @staticmethod
    def from_Task(task: Task) -> 'UserTaskOutputDto':
        task_id = task.id
        if task_id is None:
            raise Exception("Task ID cannot be None")

        sub_tasks_output_dto: list[UserTaskOutputDto] = []
        for sub_task in task.sub_tasks:
            sub_tasks_output_dto.append(UserTaskOutputDto.from_Task(sub_task))
            
        return UserTaskOutputDto(
            id=task_id,
            title=task.title,
            description=task.description,
            deadline=get_datetime_utc(task.deadline) if task.deadline is not None else None,
            priority=task.priority,
            tags=task.tags,
            status=task.status,
            is_micro_task=task.is_micro_task,
            completed_at=get_datetime_utc(task.completed_at) if hasattr(task, 'completed_at') and task.completed_at is not None else None,
            subTasks=sub_tasks_output_dto,
            planned_minutes=task.planned_minutes,
            tracked_minutes=task.tracked_minutes
        )

UserTaskOutputDto.update_forward_refs()

class EventOutputDto(BaseModel):
    id: int
    startDate: int
    endDate: int
    title: str
    tags: list[Any]
    everyWeek: bool
    everyDay: bool
    color: str | None = None
    notes: str | None = None
    task_id: int | None = None
    is_uc: bool = False
    recurrenceStart: int | None = None
    recurrenceEnd: int | None = None
    isActive: bool = True
    parentTaskCompleted: bool = False

    @staticmethod
    def from_events(events: list[Event]) -> list['EventOutputDto']:
        output_dtos_events: list[EventOutputDto] = []
        for event in events:
            event_id = event.id
            if event_id is None:
                continue 
        
            output_dtos_events.append(
                EventOutputDto(
                    id=event_id,
                    startDate=get_datetime_utc(event.date.start_date),
                    endDate=get_datetime_utc(event.date.end_date),
                    title=event.title,
                    tags=event.tags,
                    everyWeek=event.every_week,
                    everyDay=event.every_day,
                    color=event.color,
                    notes=event.notes,
                    task_id=event.task_id,
                    is_uc=event.is_uc,
                    recurrenceStart=get_datetime_utc(event.recurrence_start) if event.recurrence_start else None,
                    recurrenceEnd=get_datetime_utc(event.recurrence_end) if event.recurrence_end else None,
                    isActive=event.is_active,
                    parentTaskCompleted=event.parent_task_completed,
                )
            )

        return output_dtos_events
    
class FileOutputDto(BaseModel):
    id: int
    name: str
    text: str
    file_type: str
    archive_id: Optional[int]
    
    @staticmethod
    def from_files(files: list[File]) -> list['FileOutputDto']:
        file_output_dtos: list['FileOutputDto'] = []
        for file in files:
            file_output_dtos.append(FileOutputDto(
                id=file.id,
                name=file.name,
                text=file.text,
                file_type=file.file_type,
                archive_id=file.archive_id
            ))
        return file_output_dtos
    
class ArchiveOutputDto(BaseModel):
    id: int
    name: str
    parent_archive_id: Optional[int]
    files: list[FileOutputDto]
    sub_archives: list['ArchiveOutputDto']
    
    @staticmethod
    def from_archives(archives: list[Archive]) -> list['ArchiveOutputDto']:
        archive_output_dtos: list['ArchiveOutputDto'] = []
        
        for archive in archives:
            archive_output_dtos.append(ArchiveOutputDto(
                id=archive.id,
                name=archive.name,
                parent_archive_id=archive.parent_archive_id,
                files=FileOutputDto.from_files(archive.files),
                sub_archives=ArchiveOutputDto.from_archives(archive.sub_archives)
            ))
            
        return archive_output_dtos
    
class GradeOutputDto(BaseModel):
    id: int
    name: str
    value: float | None
    weight: float
    is_locked: bool
    
    @staticmethod
    def from_grades(grades: list[Grade]) -> list['GradeOutputDto']:
        grade_output_dtos: list['GradeOutputDto'] = []
        
        for grade in grades:
            grade_output_dtos.append(GradeOutputDto(
                id=grade.id,
                name=grade.name,
                value=grade.value,
                weight=grade.weight,
                is_locked=grade.is_locked
            ))
            
        return grade_output_dtos
    
class AcademicPeriodOutputDto(BaseModel):
    semester: int | None
    academic_year: str | None


class CurricularUnitOutputDto(BaseModel):
    id: int
    semester: int | None
    academic_year: str | None
    name: str
    grades: list[GradeOutputDto]
    ects: float = 6.0
    min_grade: float = 9.5
    target_grade: float | None = None
    
    @staticmethod
    def from_curricular_units(curricular_units: list[CurricularUnit]) -> list['CurricularUnitOutputDto']:
        cu_output_dtos: list['CurricularUnitOutputDto'] = []
        
        for cu in curricular_units:
            cu_output_dtos.append(CurricularUnitOutputDto(
                id=cu.id,
                name=cu.name,
                grades=GradeOutputDto.from_grades(cu.grades),
                ects=cu.ects,
                min_grade=cu.min_grade,
                target_grade=cu.target_grade,
                semester=cu.semester,
                academic_year=cu.academic_year,
            ))
            
        return cu_output_dtos
    
class DailyEnergyStatusOutputDto(BaseModel):
    date: float
    timeOfDay: str
    level: int
    
    @staticmethod
    def from_domain(daily_energy_status_history: list[DailyEnergyStatus]) -> list["DailyEnergyStatusOutputDto"]:
        dtos: list[DailyEnergyStatusOutputDto] = []
        for status in daily_energy_status_history:
            dtos.append(
                DailyEnergyStatusOutputDto(
                    date=get_datetime_utc_from_date(status.date_),
                    timeOfDay=status.time_of_day,
                    level=status.level
                )
            )
        return dtos
    
class WeekTimeStudyOutputDto(BaseModel):
    year: int
    week: int
    total: int
    averageBySession: float
    nOfSessions: int
    target: float | None
    
    @staticmethod
    def from_domain(domain: list[WeekTimeStudy]) -> list["WeekTimeStudyOutputDto"]:
        dtos: list[WeekTimeStudyOutputDto] = []
        for record in domain:
            dtos.append(
                WeekTimeStudyOutputDto(
                    year=record.week_and_year.year,
                    week=record.week_and_year.week,    
                    total=record.total,
                    averageBySession=record.average_by_session,
                    nOfSessions=record.n_of_sessions,
                    target=record.target
                )
            )
        return dtos
    
class MoodLogOutputDto(BaseModel):
    id: int
    value: int
    label: str
    emotions: list[str]
    impacts: list[str]
    date: int

    @staticmethod
    def from_domain(logs: list[Any]) -> list['MoodLogOutputDto']:
        output = []
        for log in logs:
            ts = get_datetime_utc(log.date_log)
            
            output.append(MoodLogOutputDto(
                id=log.id,
                value=log.value,
                label=log.label,
                emotions=log.emotions if log.emotions else [],
                impacts=log.impacts if log.impacts else [],
                date=ts
            ))
        return output
