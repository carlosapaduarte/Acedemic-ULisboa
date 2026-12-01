from datetime import date, timezone, datetime
from typing import Optional, List # Importar List
from uuid import UUID
from pydantic import BaseModel
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy import CheckConstraint, ForeignKeyConstraint, UniqueConstraint, String
from sqlmodel import Field, Relationship, SQLModel

from sqlalchemy import Column as SAColumn
from sqlalchemy import Integer
from sqlalchemy.dialects.postgresql import JSON, ARRAY as pg_ARRAY 

class UserModel(SQLModel, table=True):
    __tablename__ = "user"

    id: int = Field(primary_key=True)
    username: str = Field(index=True, unique=True)
    
    # Agora é opcional, pois utilizadores Fénix não têm password na nossa BD
    hashed_password: str | None = Field(default=None, nullable=True)
    
    fenix_id: str | None = Field(default=None, index=True, unique=True, nullable=True)
    
    institutional_email: str | None = Field(default=None, nullable=True)
    display_name: str | None = Field(default=None, nullable=True)
    academic_semester: int | None = Field(default=None, nullable=True)
    academic_year: str | None = Field(default=None, nullable=True)

    avatar_filename: str | None
    share_progress: bool | None
    receive_st_app_notifications: bool | None
    tutorial_progress: List[str] = Field(default=[], sa_column=SAColumn(JSON, nullable=False))
    study_session_time: datetime | None

    user_batches: list["BatchModel"] = Relationship(back_populates="user")
    st_planning_day: "STWeekDayPlanningModel" = Relationship(back_populates="user")
    st_events: list["STEventModel"] = Relationship(back_populates="user")
    schedule_unavailable_blocks: list["STScheduleBlockNotAvailableModel"] = Relationship(back_populates="user")
    st_tasks: list["STTaskModel"] = Relationship(back_populates="user")
    st_archives: list["STArchiveModel"] = Relationship(back_populates="user")
    st_curricular_units: list["STCurricularUnitModel"] = Relationship(back_populates="user")

    custom_colors: List[str] = Field(default=[], sa_column=SAColumn(JSONB))
    login_streak: int = Field(default=0, nullable=False)
    last_login_at: Optional[datetime] = Field(default=None)
    completed_challenges: List[str] = Field(
        default_factory=list, sa_column=SAColumn(pg_ARRAY(String), nullable=False)
    )
    completed_challenges_count: int = Field(default=0, nullable=False)
    current_challenge_level: Optional[int] = Field(default=None)
    challenge_completion_streak: int = Field(default=0, nullable=False)
    last_challenge_completion_date: Optional[date] = Field(default=None)
    challenges_completed_in_current_level: int = Field(default=0, nullable=False)
    study_sessions_completed: int = Field(default=0, nullable=False)
    total_points: int = Field(default=0, nullable=False)
    total_pomodoro_cycles: int = Field(default=0, nullable=False)

    mood_logs: list["STMoodLogModel"] = Relationship(back_populates="user")
    daily_tag: list["DailyTagModel"] = Relationship(back_populates="user")

    week_study_time: list["WeekStudyTimeModel"] = Relationship(back_populates="user")

    user_tags: List["UserTagLink"] = Relationship(
        back_populates="user",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )
    
    earned_badges: List["UserBadge"] = Relationship(back_populates="user", sa_relationship_kwargs={"cascade": "all, delete-orphan"})
    league_memberships: List["UserLeague"] = Relationship(back_populates="user", sa_relationship_kwargs={"cascade": "all, delete-orphan"})
    
class UserTagLink(SQLModel, table=True):
    __tablename__ = "user_tag_link"

    user_id: int = Field(foreign_key="user.id", primary_key=True)
    tag_id: int = Field(foreign_key="tags.id", primary_key=True)
    is_custom: bool = Field(default=False, nullable=False)
    
    user: UserModel = Relationship(back_populates="user_tags")
    tag: "TagModel" = Relationship(back_populates="user_links")

class STEventTagModel(SQLModel, table=True):
    __tablename__ = "st_event_tag"

    tag_id: int = Field(foreign_key="tags.id", primary_key=True)
    event_id: int = Field(primary_key=True)
    user_id: int

    event: "STEventModel" = Relationship(back_populates="tags_associations")
    tag_ref: "TagModel" = Relationship(back_populates="event_links")

    __table_args__ = (
        ForeignKeyConstraint(
            ['event_id', 'user_id'],
            ['st_event.id', 'st_event.user_id'],
            name="fk_st_event_tag_event_composite"
        ),
        UniqueConstraint('event_id', 'tag_id', name='uq_st_event_tag'),
    )

class STTaskTagModel(SQLModel, table=True):
    __tablename__ = "st_task_tag"

    tag_id: int = Field(foreign_key="tags.id", primary_key=True)
    task_id: int = Field(primary_key=True)
    user_id: int

    task: "STTaskModel" = Relationship(back_populates="tags_associations")
    tag_ref: "TagModel" = Relationship(back_populates="task_links")

    __table_args__ = (
        ForeignKeyConstraint(
            ['task_id', 'user_id'],
            ['st_task.id', 'st_task.user_id'],
            name="fk_st_task_tag_task_composite"
        ),
        UniqueConstraint('task_id', 'tag_id', name='uq_st_task_tag'),
    )

class TagModel(SQLModel, table=True):
    __tablename__ = "tags"
    
    id: Optional[int] = Field(default=None, sa_column=SAColumn(Integer, primary_key=True, autoincrement=True))
    name_pt: Optional[str] = Field(default=None, index=True, nullable=True)
    name_en: Optional[str] = Field(default=None, index=True, nullable=True)
    color: str = Field(nullable=False)
    is_uc: bool = Field(default=False, nullable=False)
    is_global: bool = Field(default=False, nullable=False)

    user_links: List["UserTagLink"] = Relationship(back_populates="tag")
    event_links: List["STEventTagModel"] = Relationship(back_populates="tag_ref")
    task_links: List["STTaskTagModel"] = Relationship(back_populates="tag_ref")
    daily_tag_links: List["DailyTagModel"] = Relationship(back_populates="tag")

    #events: List["STEventModel"] = Relationship(back_populates="tags", link_model=STEventTagModel)

    events: List["STEventModel"] = Relationship(
        back_populates="tags",
        link_model=STEventTagModel,
        sa_relationship_kwargs={"overlaps": "event_links,tag_ref,event"}
    )
    #tasks: List["STTaskModel"] = Relationship(back_populates="tags", link_model=STTaskTagModel)
    tasks: List["STTaskModel"] = Relationship(
        back_populates="tags",
        link_model=STTaskTagModel,
        sa_relationship_kwargs={"overlaps": "tag_ref,task_links,task"}
    )

class STEventModel(SQLModel, table=True):
    __tablename__ = "st_event"

    id: int = Field(default=None, primary_key=True)
    start_date: datetime
    end_date: datetime
    title: str
    every_week: bool
    every_day: bool = Field(default=False)
    notes: str = Field(default="", nullable=False)
    color: str = Field(nullable=False)
    is_uc: bool = Field(default=False, nullable=False)
    is_active: bool = Field(default=True, nullable=False)

    recurrence_start: Optional[datetime] = Field(default=None, nullable=True)
    recurrence_end: Optional[datetime] = Field(default=None, nullable=True)

    task_id: Optional[int] = Field(default=None, nullable=True)
    task_user_id: Optional[int] = Field(default=None, nullable=True)

    user_id: int = Field(foreign_key="user.id", primary_key=True)
    user: UserModel = Relationship(back_populates="st_events")
    
    tags_associations: List["STEventTagModel"] = Relationship(
        back_populates="event",
        sa_relationship_kwargs={
            "cascade": "all, delete-orphan",
            "overlaps": "events"
        }
    )
    tags: List[TagModel] = Relationship(
        back_populates="events",
        link_model=STEventTagModel,
        sa_relationship_kwargs={"overlaps": "event,tags_associations,event_links,tag_ref"}
    )

    __table_args__ = (
    ForeignKeyConstraint(
        ['task_id', 'task_user_id'],
        ['st_task.id', 'st_task.user_id'],
        name="fk_st_event_task_composite"
    ),
    ) 
    
class STTaskModel(SQLModel, table=True):
    __tablename__ = "st_task"

    id: int = Field(primary_key=True, default=None)
    user_id: int = Field(foreign_key="user.id", primary_key=True)

    title: str
    description: str
    deadline: datetime | None
    priority: str | None = Field(default=None, nullable=True)
    status: str
    is_micro_task: bool = Field(default=False, nullable=False)
    completed_at: datetime | None = Field(default=None, nullable=True)
    planned_minutes: int = Field(default=0, nullable=False)
    tracked_minutes: int = Field(default=0, nullable=False)

    user: "UserModel" = Relationship(back_populates="st_tasks")

    tags_associations: List["STTaskTagModel"] = Relationship(back_populates="task", sa_relationship_kwargs={"overlaps": "tasks"})
    tags: List[TagModel] = Relationship(back_populates="tasks", link_model=STTaskTagModel, sa_relationship_kwargs={"overlaps": "tags_associations,task,tag_ref,task_links"})

    parent_task_id: Optional[int] = Field(default=None, nullable=True)
    parent_user_id: Optional[int] = Field(default=None, nullable=True)

    __table_args__ = (
        ForeignKeyConstraint(
            ['parent_task_id', 'parent_user_id'],
            ['st_task.id', 'st_task.user_id']
        ),
    )

    parent_task: Optional["STTaskModel"] = Relationship(
        back_populates="subtasks",
        sa_relationship_kwargs=dict(
            remote_side='STTaskModel.id'
        )
    )

    subtasks: list["STTaskModel"] = Relationship(back_populates="parent_task")

class DailyTagModel(SQLModel, table=True):
    __tablename__ = "daily_tag"

    date_: date = Field(primary_key=True, default=None)
    tag_id: int = Field(foreign_key="tags.id", primary_key=True)

    user_id: int = Field(foreign_key="user.id")
    user: UserModel = Relationship(back_populates="daily_tag")
    tag: TagModel = Relationship(back_populates="daily_tag_links")

class BatchModel(SQLModel, table=True):
    __tablename__ = "batch"
    id: int = Field(primary_key=True, default=None)
    user_id: int = Field(foreign_key="user.id", primary_key=True)
    start_date: datetime
    level: int
    user: UserModel = Relationship(back_populates="user_batches")
    batch_days: list["BatchDayModel"] = Relationship(back_populates="batch")

class BatchDayModel(SQLModel, table=True):
    __tablename__ = "batch_day"
    id: int = Field(primary_key=True)
    batch_id: int = Field(primary_key=True)
    user_id: int = Field(primary_key=True)
    notes: str
    batch: BatchModel = Relationship(back_populates="batch_days")
    challenges: list["ChallengeModel"] = Relationship(back_populates="batch_day")
    __table_args__ = (
        ForeignKeyConstraint(
            ['batch_id', 'user_id'],
            ['batch.id', 'batch.user_id']
        ),
    )

class ChallengeModel(SQLModel, table=True):
    __tablename__ = "challenge"
    id: int = Field(primary_key=True)
    batch_day_id: int = Field(primary_key=True)
    batch_id: int = Field(primary_key=True)
    user_id: int = Field(primary_key=True)
    completion_date: datetime | None
    user_answer: Optional[str] = Field(default=None, nullable=True)
    
    batch_day: BatchDayModel = Relationship(back_populates="challenges")
    __table_args__ = (
        ForeignKeyConstraint(
            ['batch_day_id', 'batch_id', 'user_id'],
            ['batch_day.id', 'batch_day.batch_id', 'batch_day.user_id']
        ),
    )

class STWeekDayPlanningModel(SQLModel, table=True):
    __tablename__ = "st_week_day_planning"
    week_planning_day: int | None
    hour: int | None
    user_id: int = Field(foreign_key="user.id", primary_key=True)
    user: UserModel = Relationship(back_populates="st_planning_day")

class STScheduleBlockNotAvailableModel(SQLModel, table=True):
    __tablename__ = "st_schedule_block_not_available"
    week_day: int = Field(primary_key=True)
    start_hour: int = Field(primary_key=True)
    duration: int = Field(primary_key=True)
    user_id: int = Field(foreign_key="user.id", primary_key=True)
    user: UserModel = Relationship(back_populates="schedule_unavailable_blocks")

class STArchiveModel(SQLModel, table=True):
    __tablename__ = "st_archive"
    
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(nullable=False)
    
    user_id: int = Field(foreign_key="user.id", index=True)
    user: UserModel = Relationship(back_populates="st_archives")
    
    # Referência para a pasta pai
    parent_archive_id: Optional[int] = Field(default=None, foreign_key="st_archive.id")
    
    # Relação: Uma pasta pode ter várias subpastas
    sub_archives: List["STArchiveModel"] = Relationship(
        back_populates="parent_archive",
        sa_relationship_kwargs=dict(cascade="all, delete-orphan")
    )
    
    # Relação: Quem é a pasta pai desta pasta?
    parent_archive: Optional["STArchiveModel"] = Relationship(
        back_populates="sub_archives",
        sa_relationship_kwargs=dict(remote_side="STArchiveModel.id")
    )
    
    files: List["STFileModel"] = Relationship(
        back_populates="archive",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )
    
    __table_args__ = (
        # Um utilizador não pode ter duas pastas com o mesmo nome DENTRO da mesma pasta
        UniqueConstraint('name', 'user_id', 'parent_archive_id', name='uq_archive_name_per_folder'),
    )


class STFileModel(SQLModel, table=True):
    __tablename__ = "st_file"
    
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(nullable=False)
    
    text: str = Field(default="")
    file_type: str = Field(default="txt") # Pode ser 'txt', 'pdf', etc.
    
    archive_id: Optional[int] = Field(default=None, foreign_key="st_archive.id")
    user_id: int = Field(foreign_key="user.id")

    archive: "STArchiveModel" = Relationship(back_populates="files")
    
    __table_args__ = (
        UniqueConstraint('name', 'archive_id', name='uq_file_name_per_folder'),
    )

class STCurricularUnitModel(SQLModel, table=True):
    __tablename__ = "st_curricular_unit"
    
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    user_id: int = Field(foreign_key="user.id")
    semester: int | None = Field(default=None, nullable=True)
    academic_year: str | None = Field(default=None, nullable=True)

    ects: float = Field(default=6.0)
    min_grade: float = Field(default=9.5)
    target_grade: Optional[float] = Field(default=None)
    
    user: UserModel = Relationship(back_populates="st_curricular_units")
    
    # O back_populates deve bater certo com a classe Grade
    grades: list["STGradeModel"] = Relationship(
        back_populates="curricular_unit",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"}
    )
    __table_args__ = (
        UniqueConstraint("id", "user_id", name="uq_curricular_unit_owner"),
        UniqueConstraint("user_id", "name", "academic_year", "semester", name="uq_curricular_unit_period"),
        CheckConstraint(
            "(semester IS NULL AND academic_year IS NULL) OR "
            "(semester IS NOT NULL AND semester IN (1, 2) AND academic_year IS NOT NULL)",
            name="ck_curricular_unit_period",
        ),
    )

class STGradeModel(SQLModel, table=True):
    __tablename__ = "st_grade"
    
    id: Optional[int] = Field(default=None, primary_key=True)
    name: Optional[str] = Field(default="Avaliação") 
    value: float | None = Field(default=None, nullable=True)
    weight: float
    is_locked: bool = Field(default=False, nullable=False)
    user_id: int = Field(foreign_key="user.id", primary_key=True)
    
    curricular_unit_id: int = Field(primary_key=True)
    curricular_unit: "STCurricularUnitModel" = Relationship(back_populates="grades")

    __table_args__ = (
        ForeignKeyConstraint(
            ["curricular_unit_id", "user_id"],
            ["st_curricular_unit.id", "st_curricular_unit.user_id"],
            name="fk_grade_to_uc_composite"
        ),
    )

class WeekStudyTimeModel(SQLModel, table=True):
    __tablename__ = "week_study_time"
    year: int = Field(primary_key=True, default=None)
    week: int = Field(primary_key=True, default=None)
    total: int
    average_by_session: float
    n_of_sessions: int
    user_id: int = Field(foreign_key="user.id", primary_key=True)
    user: UserModel = Relationship(back_populates="week_study_time")

class FocusSessionModel(SQLModel, table=True):
    __tablename__ = "focus_session"
    user_id: int = Field(foreign_key="user.id", primary_key=True)
    id: str = Field(primary_key=True)
    ended_at: float
    planned_seconds: int
    completed: bool
    intervals: list = Field(sa_column=SAColumn(JSON, nullable=False))
    task_ids: list = Field(sa_column=SAColumn(JSON, nullable=False))

class UserBadge(SQLModel, table=True):
    __tablename__ = "user_badges"
    user_id: int = Field(foreign_key="user.id", primary_key=True)
    badge_id: int = Field(foreign_key="badges.id", primary_key=True)
    awarded_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    
    # Para metadata_json
    metadata_json: Optional[dict] = Field(
        default=None,
        sa_column=SAColumn(JSON, nullable=True)
    )

    user: UserModel = Relationship(back_populates="earned_badges")
    badge: "Badge" = Relationship(back_populates="user_badges")
    
    __table_args__ = (
        UniqueConstraint('user_id', 'badge_id', name='_user_badge_uc'),
    )

class League(SQLModel, table=True):
    __tablename__ = "leagues"

    id: Optional[int] = Field(default=None, primary_key=True)
    code: str = Field(index=True, unique=True, nullable=False)
    name: str = Field(nullable=False) # Ex: "Liga Bronze", "Liga Prata"
    description: Optional[str] = Field(default=None)
    rank: int = Field(unique=True, nullable=False) # 1 para Bronze, 2 para Prata, etc.
    badge_icon_url: Optional[str] = Field(default=None)
    
    #Critérios para ENTRAR nesta liga
    promotion_criteria_json: Optional[dict] = Field(
        default=None,
        sa_column=SAColumn(JSON, nullable=True)
    )

    #Recompensas associadas a esta liga: badges visíveis, personalização de avatar, etc.
    rewards_json: Optional[dict] = Field(
        default=None,
        sa_column=SAColumn(JSON, nullable=True) # Ex: {"badge_visibility": "silver", "avatar_customization": ["hair", "accessories"], "exclusive_themes": ["blue_theme"]}
    )

    badges: List["Badge"] = Relationship(back_populates="league")

    user_league_memberships: List["UserLeague"] = Relationship(back_populates="league")

class Badge(SQLModel, table=True):
    __tablename__ = "badges"
    id: Optional[int] = Field(default=None, primary_key=True)
    code: str = Field(index=True, unique=True, nullable=False)
    title: str = Field(nullable=False)
    description: str = Field(nullable=False)
    icon_url: Optional[str] = Field(default=None)
    app_scope: str = Field(default="common", nullable=False) # 'common', 'academic_challenge', 'study_tracker', 'all'
    is_active: bool = Field(default=True, nullable=False) # Para ativar/desativar medalhas
    criteria_json: Optional[dict] = Field(default=None, sa_column=SAColumn(JSON, nullable=True))
    display_order: Optional[int] = Field(default=None, index=True) # Para ordenar a exibição

    user_badges: List["UserBadge"] = Relationship(back_populates="badge")
    league_id: Optional[int] = Field(default=None, foreign_key="leagues.id")
    league: Optional[League] = Relationship(back_populates="badges")

class UserLeague(SQLModel, table=True):
    __tablename__ = "user_leagues"

    user_id: int = Field(foreign_key="user.id", primary_key=True)
    league_id: int = Field(foreign_key="leagues.id", primary_key=True)
    joined_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    current_level_progress: Optional[int] = Field(default=0) #Para ligas com níveis
    
    user: UserModel = Relationship(back_populates="league_memberships")
    league: League = Relationship(back_populates="user_league_memberships")

    __table_args__ = (
        UniqueConstraint('user_id', 'league_id', name='_user_league_uc'),
    )

class UpdateUserColorsDto(BaseModel):
    colors: List[str]

class STMoodLogModel(SQLModel, table=True):
    __tablename__ = "st_mood_log"

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id")
    
    # Painel 1:
    value: int 
    label: str 
    
    # Painel 2: "O que descreve melhor este sentimento?" (Lista de tags)
    emotions: List[str] = Field(default=[], sa_column=SAColumn(JSON))
    
    # Painel 3: "O que está a ter maior impacto em ti?" (Lista de tags)
    impacts: List[str] = Field(default=[], sa_column=SAColumn(JSON))
    
    date_log: datetime
    
    user: UserModel = Relationship(back_populates="mood_logs")
