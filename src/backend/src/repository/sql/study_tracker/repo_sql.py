import random
import json
from typing import Optional
from sqlmodel import Session, select, or_
from domain.study_tracker import Archive, File, MoodLog, CurricularUnit, DailyEnergyStatus, Event, Grade, Priority, Task, UnavailableScheduleBlock, WeekAndYear, WeekTimeStudy, SlotToWork, DateInterval
from exception import AlreadyExistsException, InvalidInputException, NotFoundException
from repository.sql.commons.repo_sql import CommonsSqlRepo
from repository.sql.models import database
from repository.sql.models.models import STMoodLogModel, DailyTagModel, STArchiveModel, STCurricularUnitModel, STFileModel, STGradeModel, STScheduleBlockNotAvailableModel, STEventModel, STEventTagModel, STTaskModel, STTaskTagModel, STWeekDayPlanningModel, TagModel, UserModel, UserTagLink, WeekStudyTimeModel
from datetime import datetime, date, timedelta, timezone
from repository.sql.study_tracker.repo import StudyTrackerRepo
from repository.sql.study_tracker.uc_archives import ensure_uc_archive, move_uc_archive
from sqlalchemy import delete
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload
from utils import get_datetime_utc


engine = database.get_engine()

class StudyTrackerSqlRepo(StudyTrackerRepo):    
    def update_study_tracker_app_planning_day(self, user_id: int, day: int, hour: int):
        with Session(engine) as session:
            user_model: UserModel = CommonsSqlRepo.get_user_or_raise(session,user_id)
            user_model.st_planning_day = STWeekDayPlanningModel(
                week_planning_day=day,
                hour=hour,
                user_id=user_id,
                user=user_model
            )
            session.add(user_model)
            session.commit()
            session.refresh(user_model)

    def create_event(self, user_id: int, event: Event):
        with Session(engine) as session:
            user_model: UserModel = CommonsSqlRepo.get_user_or_raise(session,user_id)

            # Generates a random ID, that is not yet taken
            random_generated_id: int = 0
            while True:
                random_generated_id: int = random.randint(1, database.POSTGRES_MAX_INTEGER_VALUE)
                statement = select(STEventModel).where(STEventModel.id == random_generated_id)
                result = session.exec(statement)
                if result.first() is None:
                    break
            rec_start_dt = event.recurrence_start
            rec_end_dt = event.recurrence_end
            new_event_model = STEventModel(
                id=random_generated_id,
                title=event.title,
                start_date=event.date.start_date,
                end_date=event.date.end_date,
                user_id=user_id,
                user=user_model,
                every_week=event.every_week,
                every_day=event.every_day,
                notes=event.notes,
                color=event.color,
                task_id=event.task_id,
                task_user_id=user_id if event.task_id else None,
                is_uc=event.is_uc,
                is_active=True,
                recurrence_start=rec_start_dt,
                recurrence_end=rec_end_dt
            )

            session.add(new_event_model)
            session.flush()
            
            for tag_input_value in event.tags:
                tag_model = None
                    
                try:
                    tag_id_from_input = int(tag_input_value)
                    tag_model = self.get_tag_by_id(session, tag_id_from_input)
                    if tag_model is None:
                        tag_model = self.get_tag_by_name(session, str(tag_input_value).lower())

                except ValueError:
                    tag_model = self.get_tag_by_name(session, str(tag_input_value).lower())

                if tag_model is None:
                    new_tag_name = str(tag_input_value).lower()
                    new_tag_model = self.create_tag(session, new_tag_name)
                    tag_model = new_tag_model
                    
                #Cria a associação
                if tag_model:
                    association = STEventTagModel(
                        user_id=user_id,
                        tag_id=tag_model.id,
                        event_id=new_event_model.id
                    )
                    session.add(association)
                    
                    #UserTagLink já existe para este user e esta tag?
                    existing_user_tag_link = session.exec(
                        select(UserTagLink).where(
                            UserTagLink.user_id == user_id,
                            UserTagLink.tag_id == tag_model.id
                        )
                    ).first()
                    
                    #Se o link não existe, cria
                    if not existing_user_tag_link:
                        new_user_tag_link = UserTagLink(user_id=user_id, tag_id=tag_model.id)
                        session.add(new_user_tag_link)

            session.commit()
            session.refresh(new_event_model)
            
        return new_event_model

    def update_event(self, user_id: int, event_id: int, event: Event):
        with Session(engine) as session:
            statement = select(STEventModel).where(STEventModel.id == event_id, STEventModel.user_id == user_id)
            event_model = session.exec(statement).first()
            if not event_model:
                return
            if not event_model.is_active:
                raise NotFoundException(event_id)
            event_model.title = event.title
            event_model.start_date = event.date.start_date
            event_model.end_date = event.date.end_date
            event_model.every_week = event.every_week
            event_model.every_day = event.every_day
            event_model.notes = event.notes
            event_model.color = event.color
            event_model.is_uc = event.is_uc
            
            event_model.recurrence_start = event.recurrence_start
            event_model.recurrence_end = event.recurrence_end

            event_model.tags_associations.clear()
            
            # 2. Adicionar as novas tags
            for tag_input_value in event.tags:
                tag_model = None
                try:
                    tag_id_from_input = int(tag_input_value)
                    tag_model = self.get_tag_by_id(session, tag_id_from_input)
                    if tag_model is None:
                        tag_model = self.get_tag_by_name(session, str(tag_input_value).lower())
                except ValueError:
                    tag_model = self.get_tag_by_name(session, str(tag_input_value).lower())

                if tag_model is None:
                    new_tag_name = str(tag_input_value).lower()
                    new_tag_model = self.create_tag(session, new_tag_name)
                    tag_model = new_tag_model
                    
                if tag_model:
                    association = STEventTagModel(
                        user_id=user_id,
                        tag_id=tag_model.id
                    )
                    event_model.tags_associations.append(association)
                    
                    # Verificar/Criar UserTagLink (para estatísticas)
                    existing_user_tag_link = session.exec(
                        select(UserTagLink).where(
                            UserTagLink.user_id == user_id,
                            UserTagLink.tag_id == tag_model.id
                        )
                    ).first()
                    
                    if not existing_user_tag_link:
                        new_user_tag_link = UserTagLink(user_id=user_id, tag_id=tag_model.id)
                        session.add(new_user_tag_link)

            session.add(event_model)
            session.commit()
            session.refresh(event_model)
            
    def delete_event(self, user_id: int, event_id: int):
        with Session(engine) as session:
            statement = select(STEventModel)\
                .where(STEventModel.user_id == user_id)\
                .where(STEventModel.id == event_id) 
            result = session.exec(statement)            
            event_model = result.first()
            if event_model is None:
                raise NotFoundException(event_id)
            if not event_model.is_active:
                raise NotFoundException(event_id)
            
            session.delete(event_model)
            session.commit()
        
    # Delete events with certain title    
    def delete_events(self, user_id: int, title: str):
        with Session(engine) as session:
            statement = select(STEventModel)\
                .where(STEventModel.user_id == user_id)\
                .where(STEventModel.title == title)  
            result = session.exec(statement)            
            events_models = result.all()
            for event in events_models:
                StudyTrackerSqlRepo.delete_event(self, user_id, event.id)
    
    def get_tag_by_name(self, session: Session, tag_name: str) -> TagModel | None:
        """Busca uma tag pelo nome (CASE INSENSITIVE)."""
        statement = select(TagModel).where( or_(TagModel.name_pt.ilike(tag_name),TagModel.name_en.ilike(tag_name)))
        tag = session.scalars(statement).first()
        return tag
    
    def get_tag_by_id(self, session: Session, tag_id: int) -> TagModel | None:
        """Busca uma tag pelo ID."""
        statement = select(TagModel).where(TagModel.id == tag_id)
        return session.exec(statement).first()
    
    def create_tag(self, session: Session, tag_name: str) -> TagModel:
        """Cria uma nova tag com o nome dado."""
        new_tag = TagModel(name=tag_name)
        session.add(new_tag)
        session.flush()
        session.refresh(new_tag)
        return new_tag
    
    @staticmethod
    def is_today(date_1: datetime) -> bool:
        today = datetime.today()
        return date_1.year == today.year and date_1.month == today.month and date_1.day == today.day
    
    @staticmethod
    def is_study_event(event: STEventModel) -> bool:
        for tag in event.tags:
            if (tag.name_pt and tag.name_pt.lower() == "study") or (tag.name_en and tag.name_en.lower() == "study"):
                return True
        return False

    def get_events(
        self, 
        user_id: int, 
        filter_today: bool, 
        recurrentEvents: bool, 
        study_events: bool, 
        week_number: int | None
    ) -> list[Event]:
        
        with Session(engine) as session:
            statement = (
                select(STEventModel)
                .where(STEventModel.user_id == user_id)
                .where(STEventModel.is_active == True)
                .options(
                    selectinload(STEventModel.tags_associations).selectinload(STEventTagModel.tag_ref)
                )
            )
                
            if recurrentEvents:
                statement = statement.where(or_(STEventModel.every_week == True, STEventModel.every_day == True))
            
            results = list(session.exec(statement))

            events_to_return: list[STEventModel] = []
            now = datetime.now() 

            for event in results:
                should_add = False
                
                # 1. Filtro "Hoje" (Dashboard)
                if filter_today:
                    is_today = StudyTrackerSqlRepo.is_today(event.start_date)
                    is_same_weekday = event.start_date.weekday() == now.weekday()
                    
                    if event.every_week and is_same_weekday:
                        should_add = True
                    elif event.every_day:
                        should_add = True
                    elif is_today:
                        should_add = True

                    if should_add and event.recurrence_end:
                        if event.recurrence_end < now:
                             should_add = False

                # 2. Filtro por Semana (Calendário)
                elif week_number is not None:
                    event_start_week = event.start_date.isocalendar().week
                    
                    # A. Evento Recorrente (Semanal)
                    if event.every_week:
                        started_already = event_start_week <= week_number
                        not_ended = True
                        if event.recurrence_end:
                            end_week = event.recurrence_end.isocalendar().week
                            # Se acabou numa semana anterior à que pedimos
                            if end_week < week_number:
                                not_ended = False
                        
                        if started_already and not_ended:
                            should_add = True

                    # B. Evento Recorrente (Diário)
                    elif event.every_day:
                        if event_start_week <= week_number:
                            should_add = True
                            
                    # C. Evento Normal (Único)
                    else:
                        if event_start_week == week_number:
                            should_add = True
                
                else:
                    should_add = True

                if should_add:
                    events_to_return.append(event)

            if study_events:
                events_to_return = [e for e in events_to_return if StudyTrackerSqlRepo.is_study_event(e)]

            task_ids = {e.task_id for e in events_to_return if e.task_id is not None}
            task_completed_by_id: dict[int, bool] = {}
            if task_ids:
                task_models = session.exec(
                    select(STTaskModel).where(
                        STTaskModel.user_id == user_id,
                        STTaskModel.id.in_(task_ids),
                    )
                ).all()
                for tm in task_models:
                    task_completed_by_id[tm.id] = tm.status == "completed"

            return Event.from_STEventModel(events_to_return, task_completed_by_id)


    def update_receive_notifications_pref(self, user_id: int, receive: bool):
        with Session(engine) as session:
            user_model: UserModel = CommonsSqlRepo.get_user_or_raise(session,user_id)
            user_model.receive_st_app_notifications = receive            
            session.add(user_model)
            session.commit()

    def create_not_available_schedule_block(self, user_id: int, info: UnavailableScheduleBlock):
        with Session(engine) as session:
            user_model: UserModel = CommonsSqlRepo.get_user_or_raise(session,user_id)
            user_model.schedule_unavailable_blocks.append(STScheduleBlockNotAvailableModel(
                week_day=info.week_day,
                start_hour=info.start_hour,
                duration=info.duration,
                user_id=user_id
            ))
            session.add(user_model)
            session.commit()

    def get_not_available_schedule_blocks(self, user_id: int) -> list[UnavailableScheduleBlock]:
        with Session(engine) as session:
            statement = select(STScheduleBlockNotAvailableModel).where(STScheduleBlockNotAvailableModel.user_id == user_id)
            results = session.exec(statement)
        
            blocks: list[UnavailableScheduleBlock] = []
            for block_model in results:
                blocks.append(UnavailableScheduleBlock(
                    week_day=block_model.week_day,
                    start_hour=block_model.start_hour,
                    duration=block_model.duration
                ))
            return blocks
    
    @staticmethod
    def build_task(task_model: STTaskModel) -> Task:
        subtasks: list[Task] = []
        for sub_task_model in task_model.subtasks:
            subtasks.append(StudyTrackerSqlRepo.build_task(sub_task_model))

        tags: list[str] = []
        for tag_model in task_model.tags:
            tags.append(str(tag_model.id))
            
        return Task(
            id=task_model.id,
            title=task_model.title,
            description=task_model.description,
            deadline=task_model.deadline,
            priority=task_model.priority,
            tags=tags,
            status=task_model.status,
            is_micro_task=task_model.is_micro_task,
            completed_at=task_model.completed_at,
            sub_tasks=subtasks,
            planned_minutes=task_model.planned_minutes,
            tracked_minutes=task_model.tracked_minutes,
        )
        
    def get_tasks(
        self, 
        user_id: int, 
        order_by_deadline_and_priority: bool, 
        filter_uncompleted_tasks: bool, 
        filter_deadline_is_today: bool,
        year: int | None,
        week: int | None
    ) -> list[Task]:
        
        with Session(engine) as session:
            statement = select(STTaskModel)\
                .where(STTaskModel.user_id == user_id)\
                .where(STTaskModel.parent_task_id == None)\
                .options(selectinload(STTaskModel.tags))
                
            if filter_uncompleted_tasks:
                statement = statement\
                    .where(STTaskModel.status != "completed")

            result = session.exec(statement)
            task_models: list[STTaskModel] = list(result.all())
            
            # Retrieve Tasks
            tasks: list[Task] = []
            for task_model in task_models:
                tasks.append(StudyTrackerSqlRepo.build_task(task_model))
            
            tasks.sort(key=lambda task: task.id if task.id is not None else 0)
            
            if order_by_deadline_and_priority:
                tasks.sort(key=lambda task: task.deadline if task.deadline is not None else datetime.max)
                tasks.sort(key=lambda task: Priority.from_str(task.priority).value, reverse=True)
                
            if filter_deadline_is_today:
                for task in tasks:
                    if task.deadline is not None and not StudyTrackerSqlRepo.is_today(task.deadline):
                        tasks.remove(task)
                        
            if year:
                for task in tasks:
                    if task.deadline is not None and task.deadline.year != year:
                        tasks.remove(task)
                    
            if week:
                for task in tasks:
                    if task.deadline is not None and task.deadline.isocalendar().week != week:
                        tasks.remove(task)
                        
            return tasks
        
    @staticmethod
    def create_task_with_parent(
        task: Task, 
        task_id: int | None,
        user_id: int, 
        user_model: UserModel, 
        parent_task_id: int | None, 
        session: Session
    ) -> int:
        
        if task_id is None:
            while True:
                task_id = random.randint(1, database.POSTGRES_MAX_INTEGER_VALUE)
                statement = select(STTaskModel).where(STTaskModel.id == task_id)
                if session.exec(statement).first() is None:
                    break
        
        new_task_model = STTaskModel(
            id=task_id,
            title=task.title,
            description=task.description,
            deadline=task.deadline,
            priority=task.priority,
            status=task.status,
            user_id=user_id,
            parent_task_id=parent_task_id,
            is_micro_task=task.is_micro_task,
            parent_user_id=user_id if parent_task_id else None,
            planned_minutes=task.planned_minutes,
            tracked_minutes=task.tracked_minutes
        )
        session.add(new_task_model)
        session.flush()

        # Duplicate tag ids would violate the task-tag primary key.
        for tag_id_str in dict.fromkeys(task.tags):
            try:
                tag_id = int(tag_id_str)
                tag_obj = session.get(TagModel, tag_id)
            except (ValueError, TypeError):
                tag_obj = None
                
            if tag_obj:
                association = STTaskTagModel(
                tag_id=tag_obj.id,
                task_id=new_task_model.id, 
                user_id=user_id
        )
                session.add(association)

                user_link = session.exec(
                    select(UserTagLink).where(
                        UserTagLink.user_id == user_id,
                        UserTagLink.tag_id == tag_obj.id
                    )
                ).first()

                if not user_link:
                    new_link = UserTagLink(user_id=user_id, tag_id=tag_obj.id, is_custom=True) 
                    session.add(new_link)
    
        for sub_task in task.sub_tasks:
            StudyTrackerSqlRepo.create_task_with_parent(
                sub_task, 
                None,
                user_id, 
                user_model, 
                parent_task_id=new_task_model.id, 
                session=session
            )
                
        session.commit()
        return new_task_model.id

    def create_task(self, user_id: int, task: Task, task_id: int | None) -> int:
        with Session(engine) as session:
            user_model: UserModel = CommonsSqlRepo.get_user_or_raise(session,user_id)
            
            return StudyTrackerSqlRepo.create_task_with_parent(
                task, 
                task_id, 
                user_id, 
                user_model, 
                parent_task_id=task.parent_task_id, 
                session=session
            )
    
    def update_task(self, user_id: int, task_id: int, task: Task):
        with Session(engine) as session:
            statement = select(STTaskModel)\
                .where(STTaskModel.user_id == user_id)\
                .where(STTaskModel.id == task_id)
            task_model = session.exec(statement).first()
            if task_model is None:
                raise NotFoundException(f"Task with id {task_id} not found for user {user_id}")

            task_model.title = task.title
            task_model.description = task.description
            task_model.deadline = task.deadline
            task_model.priority = task.priority
            task_model.status = task.status
            task_model.is_micro_task = task.is_micro_task
            task_model.planned_minutes = task.planned_minutes
            session.add(task_model)

            statement = select(STTaskTagModel)\
                .where(STTaskTagModel.user_id == user_id)\
                .where(STTaskTagModel.task_id == task_id)
            for tag in session.exec(statement).all():
                session.delete(tag)
            session.flush()

            task_tag_ids: set[int] = set()
            for tag_id_str in task.tags:
                try:
                    tag_obj = self.get_tag_by_id(session, int(tag_id_str))
                    if tag_obj is None:
                        tag_obj = self.get_tag_by_name(session, str(tag_id_str).lower())
                except (ValueError, TypeError):
                    tag_obj = self.get_tag_by_name(session, str(tag_id_str).lower())

                if tag_obj is None:
                    continue

                task_tag_ids.add(tag_obj.id)
                session.add(
                    STTaskTagModel(
                        tag_id=tag_obj.id,
                        task_id=task_id,
                        user_id=user_id,
                    )
                )
                user_link = session.exec(
                    select(UserTagLink).where(
                        UserTagLink.user_id == user_id,
                        UserTagLink.tag_id == tag_obj.id,
                    )
                ).first()
                if not user_link:
                    session.add(
                        UserTagLink(user_id=user_id, tag_id=tag_obj.id, is_custom=True)
                    )

            linked_events = session.exec(
                select(STEventModel)
                .where(STEventModel.user_id == user_id)
                .where(STEventModel.task_user_id == user_id)
                .where(STEventModel.task_id == task_id)
            ).all()
            for event in linked_events:
                event_tag_links = session.exec(
                    select(STEventTagModel)
                    .where(STEventTagModel.user_id == user_id)
                    .where(STEventTagModel.event_id == event.id)
                ).all()
                existing_tag_ids = {link.tag_id for link in event_tag_links}
                for link in event_tag_links:
                    if link.tag_id not in task_tag_ids:
                        session.delete(link)
                for tag_id in task_tag_ids - existing_tag_ids:
                    session.add(
                        STEventTagModel(
                            user_id=user_id,
                            tag_id=tag_id,
                            event_id=event.id,
                        )
                    )

            session.commit()

    def update_task_work_sessions(
        self, user_id: int, task_id: int, slots_to_work: list[SlotToWork]
    ) -> list[SlotToWork]:
        with Session(engine) as session:
            existing_events = session.exec(
                select(STEventModel)
                .where(STEventModel.user_id == user_id)
                .where(STEventModel.task_user_id == user_id)
                .where(STEventModel.task_id == task_id)
            ).all()
            unmatched_events = list(existing_events)
            new_slots: list[SlotToWork] = []

            for slot in slots_to_work:
                matching_event = next(
                    (
                        event
                        for event in unmatched_events
                        if event.start_date == slot.start_time
                        and event.end_date == slot.end_time
                    ),
                    None,
                )
                if matching_event is not None:
                    unmatched_events.remove(matching_event)
                    continue

                if unmatched_events:
                    event = unmatched_events.pop(0)
                    event.start_date = slot.start_time
                    event.end_date = slot.end_time
                    session.add(event)
                else:
                    new_slots.append(slot)

            for event in unmatched_events:
                event.task_id = None
                event.task_user_id = None
                session.add(event)

            task = session.exec(
                select(STTaskModel)
                .where(STTaskModel.user_id == user_id)
                .where(STTaskModel.id == task_id)
            ).one()
            task.planned_minutes = sum(
                int((slot.end_time - slot.start_time).total_seconds() / 60)
                for slot in slots_to_work
            )
            session.add(task)
            session.commit()

            return new_slots

    def update_task_status(self, user_id: int, task_id: int, new_status: str) -> list[int]:
        with Session(engine) as session:
            statement = select(STTaskModel).where(STTaskModel.user_id == user_id).where(STTaskModel.id == task_id)
            result = session.exec(statement)
            task_model: STTaskModel = result.one()

            task_models = [task_model]
            if new_status == "completed":
                # Completing a task cascades down its subtree; reopening does not.
                frontier_ids = [task_id]
                while frontier_ids:
                    children = session.exec(
                        select(STTaskModel).where(
                            STTaskModel.user_id == user_id,
                            STTaskModel.parent_task_id.in_(frontier_ids),
                        )
                    ).all()
                    task_models.extend(children)
                    frontier_ids = [child.id for child in children]

            completed_at = datetime.now(timezone.utc) if new_status == "completed" else None
            for model in task_models:
                if new_status == "completed" and model.status == "completed":
                    continue
                model.status = new_status
                model.completed_at = completed_at
                session.add(model)

            updated_task_ids = [model.id for model in task_models]
            session.commit()
            return updated_task_ids
            
    def increment_task_tracked_time(self, user_id: int, task_ids: list[int], minutes: int):
        with Session(engine) as session:
            for tid in task_ids:
                statement = select(STTaskModel).where(
                    STTaskModel.id == tid, 
                    STTaskModel.user_id == user_id
                )
                task = session.exec(statement).first()
                if task:
                    task.tracked_minutes += minutes
                    session.add(task)
            session.commit()

    def create_archive(self, user_id: int, name: str, parent_archive_id: int | None = None):
        with Session(engine) as session:
            user_model: UserModel = CommonsSqlRepo.get_user_or_raise(session, user_id)
            
            statement = select(STArchiveModel).where(
                STArchiveModel.user_id == user_id,
                STArchiveModel.name == name,
                STArchiveModel.parent_archive_id == parent_archive_id
            )
            if session.exec(statement).first():
                raise ValueError("Já existe uma pasta com este nome neste local.")

            new_archive = STArchiveModel(
                name=name,
                user_id=user_id,
                parent_archive_id=parent_archive_id
            )
            session.add(new_archive)
            session.commit()
            
    def update_archive(self, user_id: int, archive_id: int, new_name: str):
        with Session(engine) as session:
            statement = select(STArchiveModel).where(STArchiveModel.id == archive_id, STArchiveModel.user_id == user_id)
            archive = session.exec(statement).first()
            if not archive:
                raise NotFoundException("Pasta não encontrada.")
            archive.name = new_name
            session.add(archive)
            session.commit()

    def delete_archive(self, user_id: int, archive_id: int):
        with Session(engine) as session:
            statement = select(STArchiveModel).where(STArchiveModel.id == archive_id, STArchiveModel.user_id == user_id)
            archive = session.exec(statement).first()
            if archive:
                session.delete(archive)
                session.commit()

    def get_archives(self, user_id: int) -> list[Archive]:
        with Session(engine) as session:
            statement = select(STArchiveModel).where(
                STArchiveModel.user_id == user_id,
                STArchiveModel.parent_archive_id == None
            )
            result = session.exec(statement)
            archive_models: list[STArchiveModel] = list(result.all())
            return Archive.from_STArchiveModel(archive_models)

    def get_root_files(self, user_id: int) -> list[File]:
        with Session(engine) as session:
            files = session.exec(
                select(STFileModel)
                .where(
                    STFileModel.user_id == user_id,
                    STFileModel.archive_id == None,
                )
                .order_by(STFileModel.id)
            ).all()
            return File.from_STFileModel(files)
        

    def create_file(self, user_id: int, archive_id: Optional[int], name: str, file_type: str = "txt", text_content: str = ""):
        from service.gamification import core as gamification_service
        with Session(engine) as session:
            
            if archive_id is not None:
                statement = select(STArchiveModel).where(
                    STArchiveModel.user_id == user_id,
                    STArchiveModel.id == archive_id
                )
                archive_model = session.exec(statement).first()
                if not archive_model:
                    raise NotFoundException("Pasta destino não encontrada.")
            
            new_file = STFileModel(
                name=name,
                text=text_content,
                file_type=file_type,
                archive_id=archive_id,
                user_id=user_id
            )
            session.add(new_file)
            session.commit()
            session.refresh(new_file)
            return new_file
                      
    def update_file(self, user_id: int, file_id: int, new_name: str | None = None, new_content: str | None = None):
        with Session(engine) as session:
            statement = select(STFileModel).where(
                STFileModel.user_id == user_id,
                STFileModel.id == file_id
            )
            file_model = session.exec(statement).first()
            if not file_model:
                raise NotFoundException("Ficheiro não encontrado.")
            
            if new_name is not None:
                file_model.name = new_name
            if new_content is not None:
                file_model.text = new_content
                
            session.add(file_model)
            session.commit()

    def delete_file(self, user_id: int, file_id: int):
        with Session(engine) as session:
            statement = select(STFileModel).where(
                STFileModel.user_id == user_id,
                STFileModel.id == file_id
            )
            file_model = session.exec(statement).first()
            if file_model:
                session.delete(file_model)
                session.commit()

    def get_curricular_units(self, user_id: int, semester: int | None = None, academic_year: str | None = None) -> list[CurricularUnit]:
        with Session(engine) as session:
            statement = select(STCurricularUnitModel)\
                .where(STCurricularUnitModel.user_id == user_id)\
                .options(selectinload(STCurricularUnitModel.grades))
            if semester is not None and academic_year is not None:
                statement = statement.where(
                    STCurricularUnitModel.semester == semester,
                    STCurricularUnitModel.academic_year == academic_year,
                )
            statement = statement.order_by(STCurricularUnitModel.name, STCurricularUnitModel.id)
            result = session.exec(statement)
            
            cu_models: list[STCurricularUnitModel] = list(result.all())
            
            return CurricularUnit.from_STCurricularUnitModel(cu_models)
        
    @staticmethod
    def _ensure_uc_tag(session: Session, user_id: int, name: str, color: str = "#5DADE2"):
        tag = session.exec(
            select(TagModel).join(UserTagLink, UserTagLink.tag_id == TagModel.id).where(
                UserTagLink.user_id == user_id,
                TagModel.is_uc == True,
                TagModel.name_pt == name,
                TagModel.name_en == name,
            )
        ).first()
        if tag:
            return tag
        tag = TagModel(name_pt=name, name_en=name, color=color, is_uc=True, is_global=False)
        session.add(tag)
        session.flush()
        session.add(UserTagLink(user_id=user_id, tag_id=tag.id, is_custom=True))
        return tag

    @staticmethod
    def _commit_curricular_unit(session: Session):
        try:
            session.commit()
        except IntegrityError as error:
            session.rollback()
            if getattr(getattr(error.orig, "diag", None), "constraint_name", None) == "uq_curricular_unit_period":
                raise AlreadyExistsException() from error
            raise

    def create_curricular_unit(self, user_id: int, name: str, ects: float, min_grade: float, semester: int, academic_year: str):
        with Session(engine) as session:
            CommonsSqlRepo.get_user_or_raise(session, user_id)
            session.exec(select(UserModel.id).where(UserModel.id == user_id).with_for_update()).one()
            
            statement = select(STCurricularUnitModel).where(
                STCurricularUnitModel.user_id == user_id, 
                STCurricularUnitModel.name == name,
                STCurricularUnitModel.semester == semester,
                STCurricularUnitModel.academic_year == academic_year,
            )
            if session.exec(statement).first():
                raise AlreadyExistsException()
                
            session.add(STCurricularUnitModel(
                user_id=user_id,
                name=name,
                ects=ects,
                min_grade=min_grade,
                semester=semester,
                academic_year=academic_year,
                grades=[]
            ))
            self._ensure_uc_tag(session, user_id, name)
            ensure_uc_archive(session, user_id, name, semester, academic_year)
            self._commit_curricular_unit(session)

    def delete_curricular_unit(self, user_id: int, curricular_unit_id: int):
        with Session(engine) as session:
            statement = select(STCurricularUnitModel).where(
                STCurricularUnitModel.user_id == user_id,
                STCurricularUnitModel.id == curricular_unit_id
            )
            uc_to_delete = session.exec(statement).first()
            
            if uc_to_delete:
                session.delete(uc_to_delete)
                session.commit()
            else:
                raise NotFoundException(curricular_unit_id)

    def update_curricular_unit(self, user_id: int, curricular_unit_id: int, new_name: str, ects: float, min_grade: float, target_grade: float | None, semester: int | None, academic_year: str | None):
        with Session(engine) as session:
            try:
                session.exec(select(UserModel.id).where(UserModel.id == user_id).with_for_update()).one()
                statement = select(STCurricularUnitModel).where(
                    STCurricularUnitModel.user_id == user_id,
                    STCurricularUnitModel.id == curricular_unit_id
                )
                uc = session.exec(statement).first()
                
                if uc:
                    if semester is None and uc.semester is not None:
                        raise InvalidInputException("An assigned curricular unit requires an academic period")
                    old_name = uc.name
                    conflicting_uc = session.exec(
                        select(STCurricularUnitModel).where(
                            STCurricularUnitModel.user_id == user_id,
                            STCurricularUnitModel.id != curricular_unit_id,
                            STCurricularUnitModel.name == new_name,
                            STCurricularUnitModel.semester == semester,
                            STCurricularUnitModel.academic_year == academic_year,
                        )
                    ).first()
                    if conflicting_uc:
                        raise AlreadyExistsException()
                    if new_name != old_name:
                        same_name_unit = session.exec(
                            select(STCurricularUnitModel).where(
                                STCurricularUnitModel.user_id == user_id,
                                STCurricularUnitModel.id != curricular_unit_id,
                                STCurricularUnitModel.name == old_name,
                            )
                        ).first()
                        matching_uc_tags = session.exec(
                            select(TagModel)
                            .join(UserTagLink, UserTagLink.tag_id == TagModel.id)
                            .where(
                                UserTagLink.user_id == user_id,
                                TagModel.is_uc == True,
                                or_(
                                    TagModel.name_pt == old_name,
                                    TagModel.name_en == old_name,
                                ),
                            )
                        ).all()
                        uc_tag = None
                        for candidate_tag in matching_uc_tags:
                            linked_user_ids = session.exec(
                                select(UserTagLink.user_id).where(
                                    UserTagLink.tag_id == candidate_tag.id
                                )
                            ).all()
                            if all(linked_user_id == user_id for linked_user_id in linked_user_ids):
                                uc_tag = candidate_tag
                                break
                        if matching_uc_tags and not uc_tag and not same_name_unit:
                            raise ValueError("UC tag is shared with another user")
                        existing_new_tag = session.exec(
                            select(TagModel).join(UserTagLink, UserTagLink.tag_id == TagModel.id).where(
                                UserTagLink.user_id == user_id,
                                TagModel.is_uc == True,
                                or_(TagModel.name_pt == new_name, TagModel.name_en == new_name),
                            )
                        ).first()
                        if uc_tag and not same_name_unit and not existing_new_tag:
                            uc_tag.name_pt = new_name
                            uc_tag.name_en = new_name
                            session.add(uc_tag)
                        else:
                            self._ensure_uc_tag(session, user_id, new_name, uc_tag.color if uc_tag else "#5DADE2")
                    move_uc_archive(
                        session, user_id,
                        (old_name, uc.semester, uc.academic_year),
                        (new_name, semester, academic_year),
                    )
                    uc.name = new_name
                    uc.ects = ects
                    uc.min_grade = min_grade
                    uc.target_grade = target_grade
                    uc.semester = semester
                    uc.academic_year = academic_year
                    session.add(uc)

                    self._commit_curricular_unit(session)
                else:
                    raise NotFoundException(curricular_unit_id)
            except Exception:
                session.rollback()
                raise
            
    def create_grade(self, user_id: int, curricular_unit_id: int, grade: Grade):
        with Session(engine) as session:
            statement = select(STCurricularUnitModel)\
                .where(STCurricularUnitModel.user_id == user_id)\
                .where(STCurricularUnitModel.id == curricular_unit_id)\
                .with_for_update()
            result = session.exec(statement)
            curricular_unit_model = result.first()
            if not curricular_unit_model:
                raise NotFoundException(curricular_unit_id)
            if sum(item.weight for item in curricular_unit_model.grades) + grade.weight > 100 + 1e-9:
                raise InvalidInputException("Total grade weight exceeds 100%")
            
            curricular_unit_model.grades.append(STGradeModel(
                id=random.randint(1, 999999999), 
                name=grade.name,
                value=grade.value,
                weight=grade.weight,
                curricular_unit_id=curricular_unit_model.id,
                user_id=user_id
            ))
            session.add(curricular_unit_model)
            session.commit()

    def update_grade_value(self, user_id: int, curricular_unit_id: int, grade_id: int, new_value: float | None):
        with Session(engine) as session:
            statement = select(STGradeModel).where(
                STGradeModel.id == grade_id,
                STGradeModel.user_id == user_id,
                STGradeModel.curricular_unit_id == curricular_unit_id
            ).with_for_update()
            grade_model = session.exec(statement).first()
            if not grade_model:
                raise NotFoundException(f"Grade with id {grade_id} not found")
            
            if grade_model.is_locked:
                raise InvalidInputException("Unlock the grade before editing it")
            grade_model.value = new_value
            session.add(grade_model)
            session.commit()

    def update_grade_lock(self, user_id: int, curricular_unit_id: int, grade_id: int, is_locked: bool):
        with Session(engine) as session:
            grade = session.exec(select(STGradeModel).where(
                STGradeModel.id == grade_id,
                STGradeModel.user_id == user_id,
                STGradeModel.curricular_unit_id == curricular_unit_id,
            ).with_for_update()).first()
            if not grade:
                raise NotFoundException(grade_id)
            if is_locked and grade.value is None:
                raise InvalidInputException("An empty grade cannot be locked")
            grade.is_locked = is_locked
            session.add(grade)
            session.commit()

    def get_academic_period(self, user_id: int):
        with Session(engine) as session:
            user = CommonsSqlRepo.get_user_or_raise(session, user_id)
            return {"semester": user.academic_semester, "academic_year": user.academic_year}

    def update_academic_period(self, user_id: int, semester: int | None, academic_year: str | None):
        with Session(engine) as session:
            user = CommonsSqlRepo.get_user_or_raise(session, user_id)
            user.academic_semester = semester
            user.academic_year = academic_year
            session.add(user)
            session.commit()

    def delete_grade(self, user_id: int, curricular_unit_id: int, grade_id: int):
        with Session(engine) as session:
            statement = select(STGradeModel).where(
                STGradeModel.id == grade_id,
                STGradeModel.user_id == user_id,
                STGradeModel.curricular_unit_id == curricular_unit_id
            ).with_for_update()
            
            result = session.exec(statement)
            grade_model_to_delete = result.first()
            
            if not grade_model_to_delete:
                raise NotFoundException(f"Grade with id {grade_id} not found for user {user_id}")
            if grade_model_to_delete.is_locked:
                raise InvalidInputException("Unlock the grade before deleting it")
            
            session.delete(grade_model_to_delete)
            session.commit()
            
    def create_mood_log(self, user_id: int, value: int, label: str, emotions: list[str], impacts: list[str], date_log: datetime):
        with Session(engine) as session:
            # 1. Definir o intervalo do dia (00:00:00 até 23:59:59)
            start_of_day = date_log.replace(hour=0, minute=0, second=0, microsecond=0)
            end_of_day = date_log.replace(hour=23, minute=59, second=59, microsecond=999999)

            # 2. Procurar se já existe um log neste dia para este user
            statement = select(STMoodLogModel).where(
                STMoodLogModel.user_id == user_id,
                STMoodLogModel.date_log >= start_of_day,
                STMoodLogModel.date_log <= end_of_day
            )
            existing_log = session.exec(statement).first()

            if existing_log:
                # ATUALIZAR (OVERWRITE)
                existing_log.value = value
                existing_log.label = label
                existing_log.emotions = emotions
                existing_log.impacts = impacts
                existing_log.date_log = date_log 
                
                session.add(existing_log)
                mood_log = existing_log
            else:
                # CRIAR NOVO
                mood_log = STMoodLogModel(
                    user_id=user_id,
                    value=value,
                    label=label,
                    emotions=emotions,
                    impacts=impacts,
                    date_log=date_log
                )
                session.add(mood_log)

            session.commit()
            session.refresh(mood_log)
            return mood_log
        
    def create_daily_tags(self, user_id: int, tags: list[str], _date: date):
        with Session(engine) as session:
            for tag in tags:
                statement = select(DailyTagModel)\
                    .where(DailyTagModel.user_id == user_id)\
                    .where(DailyTagModel.tag == tag)
                
                result = session.exec(statement)
                res = result.first()
                if res is not None:
                    if StudyTrackerSqlRepo.is_same_day(res.date_, _date):
                        continue
                
                daily_energy_stat = DailyTagModel(
                    date_=_date,
                    tag=tag,
                    user_id=user_id
                )        
                session.add(daily_energy_stat)
            session.commit()        
            
    def get_daily_tags(self, user_id: int, _date: date) -> list[str]:
        with Session(engine) as session:
            statement = select(DailyTagModel)\
                .where(DailyTagModel.user_id == user_id)
                
            result = session.exec(statement)
            daily_tags_models: list[DailyTagModel] = list(result.all())
            daily_tags: list[str] = []
            for tag_model in daily_tags_models:
                if StudyTrackerSqlRepo.is_same_day(tag_model.date_, _date):
                    daily_tags.append(tag_model.tag)
                
            return daily_tags
            
    @staticmethod
    def compute_elapsed_minutes(date1: datetime, date2: datetime) -> int:
        total_seconds = (get_datetime_utc(date1) - get_datetime_utc(date2))
        return int(total_seconds / 60) 
            
    def get_time_spent_by_tag(self, user_id: int) -> dict[int, dict[int, dict[str, int]]]:
        with Session(engine) as session:
            statement = (
                select(STEventModel)
                .where(STEventModel.user_id == user_id)
                .where(STEventModel.is_active == True)
                .options(
                    selectinload(STEventModel.tags_associations).selectinload(STEventTagModel.tag_ref)
                )
            )
            events = session.exec(statement).all()
            stats: dict[int, dict[int, dict[str, int]]] = {}

            # Definir janela de análise (Ano Atual)
            now = datetime.now()
            start_of_year = datetime(now.year, 1, 1)
            end_of_year = datetime(now.year, 12, 31)

            for event in events:
                duration_minutes = StudyTrackerSqlRepo.compute_elapsed_minutes(event.end_date, event.start_date)
                
                # Se não tiver tags, conta como "Sem Tag"
                tags_to_process = [
                    association.tag_ref
                    for association in event.tags_associations
                    if association.tag_ref is not None
                ]
                
                # Função auxiliar para adicionar aos stats
                def add_to_stats(date_ref: datetime):
                    y = date_ref.year
                    w = date_ref.isocalendar().week
                    if y not in stats: stats[y] = {}
                    if w not in stats[y]: stats[y][w] = {}
                    
                    if not tags_to_process:
                         current_val = stats[y][w].get("Sem Tag", 0)
                         stats[y][w]["Sem Tag"] = current_val + duration_minutes
                    else:
                        for tag in tags_to_process:
                            name = tag.name_pt or tag.name_en or "Sem Nome"
                            current_val = stats[y][w].get(name, 0)
                            stats[y][w][name] = current_val + duration_minutes

                if not event.every_week and not event.every_day:
                    add_to_stats(event.start_date)
                else:
                    current_sim_date = event.start_date
                    if current_sim_date < start_of_year:
                        current_sim_date = current_sim_date.replace(year=now.year, month=1, day=1)

                    while current_sim_date <= end_of_year:
                        if event.recurrence_start and current_sim_date < event.recurrence_start:
                            current_sim_date += timedelta(days=1)
                            continue
                        if event.recurrence_end and current_sim_date > event.recurrence_end:
                            break

                        if event.every_week:
                            if current_sim_date.weekday() == event.start_date.weekday():
                                add_to_stats(current_sim_date)
                        elif event.every_day:
                            add_to_stats(current_sim_date)

                        current_sim_date += timedelta(days=1)

            return stats
        
    def get_total_time_study_per_week(self, user_id: int) -> list[WeekTimeStudy]:
        with Session(engine) as session:
            statement = select(WeekStudyTimeModel)\
                .where(WeekStudyTimeModel.user_id == user_id)
                
            result = session.exec(statement)
            week_study_time_history: list[WeekStudyTimeModel] = list(result.all())
            return WeekTimeStudy.from_STCurricularUnitModel(week_study_time_history)          
    
    def increment_week_study_time(self, user_id: int, week_and_year: WeekAndYear, minutes: int):
        with Session(engine) as session:
            statement = select(WeekStudyTimeModel)\
                .where(WeekStudyTimeModel.user_id == user_id)\
                .where(WeekStudyTimeModel.year == week_and_year.year)\
                .where(WeekStudyTimeModel.week == week_and_year.week)
                    
            result = session.exec(statement)
            week_study_time_model: WeekStudyTimeModel | None = result.first()
            
            if week_study_time_model is None:
                new_model = WeekStudyTimeModel(
                    year=week_and_year.year,
                    week=week_and_year.week,
                    total=minutes,
                    average_by_session=0,
                    n_of_sessions=0,
                    user_id=user_id
                )
                session.add(new_model)
                session.commit()
            else:
                week_study_time_model.total += minutes
                session.add(week_study_time_model)
                session.commit()
                
    def override_study_session_start_date(self, user_id: int):
        with Session(engine) as session:
            statement = select(UserModel)\
                .where(UserModel.id == user_id)   
            result = session.exec(statement)
            user_model: UserModel | None = result.first()            
            if user_model is None:
                raise NotFoundException(user_id)
            user_model.study_session_time = datetime.now()
            session.add(user_model)
            session.commit()
            
    def get_study_session_start_date(self, user_id: int) -> datetime:
        with Session(engine) as session:
            statement = select(UserModel)\
                .where(UserModel.id == user_id)  
            result = session.exec(statement)
            user_model: UserModel | None = result.first()            
            if user_model is None:
                raise NotFoundException(user_id)
            start = user_model.study_session_time
            if start is None:
                raise NotFoundException(user_id)
            return start

    def update_week_time_average_study_time(self, user_id: int, week_and_year: WeekAndYear, study_session_time: int):
        with Session(engine) as session:
            statement = select(WeekStudyTimeModel)\
                .where(WeekStudyTimeModel.user_id == user_id)\
                .where(WeekStudyTimeModel.year == week_and_year.year)\
                .where(WeekStudyTimeModel.week == week_and_year.week)
                    
            result = session.exec(statement)
            week_study_time_model: WeekStudyTimeModel | None = result.first()
            
            if week_study_time_model is None:
                week_study_time_model = WeekStudyTimeModel(
                    year=week_and_year.year,
                    week=week_and_year.week,
                    total=study_session_time,
                    average_by_session=study_session_time,
                    n_of_sessions=1,
                    user_id=user_id,
                )
            else:
                if week_study_time_model.n_of_sessions == 0:
                    new_average = study_session_time
                else:
                    new_average = (
                        (week_study_time_model.average_by_session * week_study_time_model.n_of_sessions)
                        + study_session_time
                    ) / (week_study_time_model.n_of_sessions + 1)
                    new_average = round(new_average, 1)
                week_study_time_model.average_by_session = new_average
                week_study_time_model.n_of_sessions += 1
            session.add(week_study_time_model)
            session.commit()
    
    def get_task(self, user_id: int, task_id: int) -> Task:
        with Session(engine) as session:
            statement = select(STTaskModel)\
                .where(STTaskModel.user_id == user_id)\
                .where(STTaskModel.id == task_id)\
                .options(selectinload(STTaskModel.tags))           

            task_model = session.exec(statement).first()
            if not task_model:
                raise NotFoundException(f"Task with id {task_id} not found for user {user_id}")           

            return StudyTrackerSqlRepo.build_task(task_model)

    def delete_task(self, user_id: int, task_id: int):
        with Session(engine) as session:
            statement = select(STTaskModel)\
                .where(STTaskModel.user_id == user_id)\
                .where(STTaskModel.id == task_id)            

            task_to_delete = session.exec(statement).first()
            if not task_to_delete:
                raise NotFoundException(f"Task with id {task_id} not found for user {user_id}")

            now = datetime.now()
            linked_events = session.exec(
                select(STEventModel)
                .where(STEventModel.user_id == user_id)
                .where(STEventModel.task_user_id == user_id)
                .where(STEventModel.task_id == task_id)
            ).all()
            future_event_ids = []
            for event in linked_events:
                if event.start_date > now:
                    future_event_ids.append(event.id)
                else:
                    event.task_id = None
                    event.task_user_id = None
                    session.add(event)

            if future_event_ids:
                session.exec(
                    delete(STEventTagModel).where(
                        STEventTagModel.user_id == user_id,
                        STEventTagModel.event_id.in_(future_event_ids),
                    )
                )
                session.exec(
                    delete(STEventModel).where(
                        STEventModel.user_id == user_id,
                        STEventModel.id.in_(future_event_ids),
                    )
                )

            child_tasks = session.exec(
                select(STTaskModel)
                .where(STTaskModel.user_id == user_id)
                .where(STTaskModel.parent_user_id == user_id)
                .where(STTaskModel.parent_task_id == task_id)
            ).all()
            for child_task in child_tasks:
                child_task.parent_task_id = None
                child_task.parent_user_id = None
                session.add(child_task)

            tag_links_to_delete = session.exec(
                select(STTaskTagModel)
                .where(STTaskTagModel.user_id == user_id)
                .where(STTaskTagModel.task_id == task_id)
            ).all()
            for link in tag_links_to_delete:
                session.delete(link)

            session.flush()
            session.delete(task_to_delete)
            session.commit()

    def deactivate_future_task_events(self, user_id: int, task_id: int):
        now = datetime.now(timezone.utc)
        with Session(engine) as session:
            statement = select(STEventModel).where(
                STEventModel.user_id == user_id,
                STEventModel.task_id == task_id,
                STEventModel.start_date > now,
            )
            for event in session.exec(statement).all():
                event.is_active = False
                session.add(event)
            session.commit()

    def reactivate_inactive_task_events(self, user_id: int, task_id: int):
        with Session(engine) as session:
            statement = select(STEventModel).where(
                STEventModel.user_id == user_id,
                STEventModel.task_id == task_id,
                STEventModel.is_active == False,
            )
            for event in session.exec(statement).all():
                event.is_active = True
                session.add(event)
            session.commit()

    def delete_tag(self, session: Session, tag_id: int) -> bool:
        tag = session.get(TagModel, tag_id)
        if tag is None:
            return False
        session.delete(tag)
        session.commit()
        return True
    
    def get_mood_logs(self, user_id: int) -> list[MoodLog]:
        with Session(engine) as session:
            # Faz a query à tabela mood_logs
            logs_models = session.exec(
                select(STMoodLogModel).where(STMoodLogModel.user_id == user_id)
            ).all()
            
            domain_logs = []
            for log in logs_models:
                # Garante que emotions e impacts são listas, mesmo que venham como strings da BD
                emotions_data = log.emotions
                if isinstance(emotions_data, str):
                    try:
                        emotions_data = json.loads(emotions_data)
                    except:
                        emotions_data = []

                impacts_data = log.impacts
                if isinstance(impacts_data, str):
                    try:
                        impacts_data = json.loads(impacts_data)
                    except:
                        impacts_data = []

                domain_logs.append(MoodLog(
                    id=log.id,
                    user_id=log.user_id,
                    value=log.value,
                    label=log.label,
                    emotions=emotions_data if emotions_data else [],
                    impacts=impacts_data if impacts_data else [],
                    date_log=log.date_log
                ))
            
            return domain_logs
        
    def mark_tutorial_as_seen(self, user_id: int, tutorial_key: str):
        with Session(engine) as session:
            user_model: UserModel = CommonsSqlRepo.get_user_or_raise(session, user_id)
            
            current_progress = list(user_model.tutorial_progress) if user_model.tutorial_progress else []
            
            if tutorial_key not in current_progress:
                current_progress.append(tutorial_key)
                user_model.tutorial_progress = current_progress
                
                session.add(user_model)
                session.commit()
                session.refresh(user_model)
