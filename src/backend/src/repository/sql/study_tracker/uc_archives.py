"""Notes folders for curricular units: "<academic year>" > "<n>.º Semestre" > "<UC name>"."""
from typing import Optional

from sqlmodel import Session, select

from repository.sql.models.models import STArchiveModel


def semester_folder_name(semester: int) -> str:
    return f"{semester}.º Semestre"


def _find_archive(session: Session, user_id: int, name: str, parent_id: Optional[int]) -> Optional[STArchiveModel]:
    parent_filter = STArchiveModel.parent_archive_id == None if parent_id is None else STArchiveModel.parent_archive_id == parent_id
    return session.exec(
        select(STArchiveModel).where(
            STArchiveModel.user_id == user_id,
            STArchiveModel.name == name,
            parent_filter,
        ).order_by(STArchiveModel.id)
    ).first()


def _ensure_archive(session: Session, user_id: int, name: str, parent_id: Optional[int]) -> STArchiveModel:
    archive = _find_archive(session, user_id, name, parent_id)
    if archive:
        return archive
    archive = STArchiveModel(name=name, user_id=user_id, parent_archive_id=parent_id)
    session.add(archive)
    session.flush()
    return archive


def _ensure_period_folder(session: Session, user_id: int, semester: int, academic_year: str) -> STArchiveModel:
    year_folder = _ensure_archive(session, user_id, academic_year, None)
    return _ensure_archive(session, user_id, semester_folder_name(semester), year_folder.id)


def _find_uc_archive(session: Session, user_id: int, name: str, semester: Optional[int], academic_year: Optional[str]) -> Optional[STArchiveModel]:
    if semester is None or not academic_year:
        return None
    year_folder = _find_archive(session, user_id, academic_year, None)
    if not year_folder:
        return None
    semester_folder = _find_archive(session, user_id, semester_folder_name(semester), year_folder.id)
    if not semester_folder:
        return None
    return _find_archive(session, user_id, name, semester_folder.id)


def ensure_uc_archive(session: Session, user_id: int, name: str, semester: Optional[int], academic_year: Optional[str]) -> Optional[STArchiveModel]:
    """Create (or reuse) the folder of a curricular unit. Units without a period get no folder."""
    if semester is None or not academic_year:
        return None
    period_folder = _ensure_period_folder(session, user_id, semester, academic_year)
    return _ensure_archive(session, user_id, name, period_folder.id)


def move_uc_archive(
    session: Session,
    user_id: int,
    old: tuple[str, Optional[int], Optional[str]],
    new: tuple[str, Optional[int], Optional[str]],
) -> Optional[STArchiveModel]:
    """Keep a UC folder (and its notes) in sync after the UC is renamed or moved to another period."""
    if old == new:
        return ensure_uc_archive(session, user_id, *new)
    new_name, new_semester, new_year = new
    if new_semester is None or not new_year:
        return None
    existing = _find_uc_archive(session, user_id, *old)
    if not existing:
        return ensure_uc_archive(session, user_id, *new)
    target_parent = _ensure_period_folder(session, user_id, new_semester, new_year)
    if _find_archive(session, user_id, new_name, target_parent.id):
        return ensure_uc_archive(session, user_id, *new)
    existing.name = new_name
    existing.parent_archive_id = target_parent.id
    session.add(existing)
    session.flush()
    return existing
