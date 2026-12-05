# src/backend/src/router/commons/router_commons.py

from datetime import timedelta
from router.commons.dtos.gamification_dtos import BadgeResponse
from sqlmodel import select, Session # Importar Session síncrona
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
import jwt
from sqlalchemy import or_
from service.gamification import core as gamification_service
from repository.sql.models.models import TagModel, UserModel, UserTagLink, STCurricularUnitModel
from repository.sql.study_tracker.uc_archives import move_uc_archive
from pydantic import BaseModel
#from service.common.badge_service import 
from repository.sql.models.database import get_session as get_db_session
from typing import Annotated, Any, List
from repository.sql.models.database import ensure_predefined_user_tags
from router.commons.dtos.output_dtos import TagOutputDto
from router.academic_challenge.dtos.input_dtos import SetShareProgressPreferenceDto
from router.commons.dtos.input_dtos import CreateUserInputDto, SetUserAvatarDto, TutorialProgressInputDto, ResetTutorialInputDto
from router.study_tracker.dtos.input_dtos import CreateTagInputDto, UpdateTagInputDto
from router.commons.dtos.output_dtos import UserOutputDto
from service.common import common as common_service
from service.common.security import ACCESS_TOKEN_EXPIRE_MINUTES, ALGORITHM, SECRET_KEY, TokenData, create_access_token

router = APIRouter(
    prefix="/commons",
)

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="commons/token")

def get_current_user_id(token: Annotated[str, Depends(oauth2_scheme)], db: Annotated[Session, Depends(get_db_session)]) -> int:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload: dict[str, Any] = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: Any = payload.get("sub")
        if username is None:
            raise credentials_exception
        token_data = TokenData(username=username)
    except jwt.InvalidTokenError:
        raise credentials_exception
    
    id = common_service.get_user_id_from_username(db=db, username=token_data.username)
    if id is None:
        raise credentials_exception
    return id

class Token(BaseModel):
    access_token: str
    token_type: str
    newly_awarded_badges: List[BadgeResponse] = []

TUTORIAL_KEYS = {
    "tracker": {
        "onboarding_general", "page_calendar", "page_statistics",
        "page_pomodoro", "page_tasks", "page_notes", "page_curricular_units",
    },
    "challenge": {
        "challenge_home", "challenge_level_selection", "challenge_challenges",
        "challenge_calendar", "challenge_badges", "challenge_settings",
    },
}

@router.put("/users/me/tutorial", status_code=204)
def mark_tutorial_seen(
    user_id: Annotated[int, Depends(get_current_user_id)],
    dto: TutorialProgressInputDto,
    db: Session = Depends(get_db_session),
):
    if dto.tutorial_key not in set().union(*TUTORIAL_KEYS.values()):
        raise HTTPException(status_code=422, detail="Unknown tutorial key")
    user = db.get(UserModel, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    progress = list(user.tutorial_progress or [])
    if dto.tutorial_key not in progress:
        user.tutorial_progress = [*progress, dto.tutorial_key]
        db.add(user)
        db.commit()

@router.post("/users/me/tutorial/reset", status_code=204)
def reset_tutorial(
    user_id: Annotated[int, Depends(get_current_user_id)],
    dto: ResetTutorialInputDto,
    db: Session = Depends(get_db_session),
):
    user = db.get(UserModel, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    user.tutorial_progress = [
        key for key in (user.tutorial_progress or [])
        if key not in TUTORIAL_KEYS[dto.application]
    ]
    db.add(user)
    db.commit()

@router.post("/token")
def login_for_access_token(
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
    db: Annotated[Session, Depends(get_db_session)]
) -> Token:
    user = common_service.authenticate_user(db, form_data.username, form_data.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    newly_awarded_badges = []
    if user.id:
        newly_awarded_badges = gamification_service.update_login_streak(db, user.id)
            
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.username}, expires_delta=access_token_expires
    )
    return Token(access_token=access_token, token_type="bearer", newly_awarded_badges=newly_awarded_badges)

@router.get("/test-token")
async def test_token_validity(
    _: Annotated[int, Depends(get_current_user_id)]
):
    return

"""
    Creates a new user.
    It does not replace the login action, which is required to create the JWT token.
"""
@router.post("/create-user", response_model=UserOutputDto)
@router.post("/create-user", response_model=UserOutputDto)
def create_user_route(
    dto: CreateUserInputDto,
    db: Annotated[Session, Depends(get_db_session)] 
):
    existing_user = (db.exec(select(UserModel).where(UserModel.username == dto.username))).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"type": "USERNAME_ALREADY_EXISTS", "field": "username"}
        )
    try:
        new_user = common_service.create_user(db, dto)
        if not new_user:
            raise Exception("Erro: create_user retornou None")

        return UserOutputDto.fromUser(new_user)
        
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        print(f"Erro ao criar utilizador e tags: {str(e)}") 
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"type": "USER_CREATION_FAILED", "field": "general"}
)


@router.get("/users/me", response_model=UserOutputDto)
def get_user_info( 
    user_id: Annotated[int, Depends(get_current_user_id)],
    db: Annotated[Session, Depends(get_db_session)]
) -> UserOutputDto:
    user_domain = common_service.get_user_info(db, user_id)
    if user_domain is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="User not found")
    
    dto = UserOutputDto.fromUser(user_domain)
    user_db = db.get(UserModel, user_id)
    
    if user_db:
        dto.displayName = user_db.display_name
        dto.institutional_email = user_db.institutional_email
        
        if user_db.custom_colors:
            dto.custom_colors = user_db.custom_colors
        
        if user_db.tutorial_progress:
            dto.tutorial_progress = user_db.tutorial_progress
            
    return dto

@router.put("/users/me/publish-state", status_code=status.HTTP_204_NO_CONTENT)
def set_share_progress_preference( 
    user_id: Annotated[int, Depends(get_current_user_id)],
    input_dto: SetShareProgressPreferenceDto,
    db: Annotated[Session, Depends(get_db_session)]
):

    common_service.set_share_progress_preference(db, user_id, input_dto.shareProgress)

@router.put("/users/me/avatar", status_code=status.HTTP_204_NO_CONTENT)
def set_user_avatar( 
    user_id: Annotated[int, Depends(get_current_user_id)],
    input_dto: SetUserAvatarDto,
    db: Annotated[Session, Depends(get_db_session)]
):
    common_service.set_user_avatar(db, user_id, input_dto.avatarFilename)

@router.get("/users/me/tags", response_model=List[TagOutputDto])
def get_user_tags( 
    current_user_id: Annotated[int, Depends(get_current_user_id)],
    db: Annotated[Session, Depends(get_db_session)]
):
    try:
        ensure_predefined_user_tags(db, current_user_id)
        db.commit()
        user_tag_data = (db.exec(
            select(UserTagLink, TagModel)
            .join(TagModel, UserTagLink.tag_id == TagModel.id)
            .where(UserTagLink.user_id == current_user_id)
        )).all()

        if not user_tag_data:
            return []
        
        response_tags = []
        for link, tag in user_tag_data:
            response_tags.append(
                TagOutputDto(
                    id=str(tag.id),
                    name_pt=tag.name_pt,
                    name_en=tag.name_en,
                    user_id=link.user_id,
                    is_custom=link.is_custom,
                    color=tag.color,
                    is_uc=tag.is_uc
                )
            )
        return response_tags
    except Exception as e:
        print(f"(: Error fetching user tags: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to fetch user tags"
        )

@router.delete("/users/me/tags/{tag_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user_tag( 
    tag_id: int,
    current_user_id: Annotated[int, Depends(get_current_user_id)],
    db: Annotated[Session, Depends(get_db_session)]
):
    try:

        user_tag_link = (db.exec(
            select(UserTagLink).where(
                UserTagLink.user_id == current_user_id,
                UserTagLink.tag_id == tag_id
            )
        )).first()

        if not user_tag_link:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Tag não encontrada para este utilizador."
            )

        tag = db.get(TagModel, tag_id)
        if tag is not None and not user_tag_link.is_custom and not tag.is_uc:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Predefined tags cannot be deleted.",
            )

        db.delete(user_tag_link)
        db.commit()

    except HTTPException:
        raise
    except Exception as e:
        print(f"Erro ao apagar tag {tag_id} do utilizador {current_user_id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha ao apagar tag."
        )


@router.post("/users/me/tags", response_model=TagOutputDto, status_code=status.HTTP_201_CREATED)
def create_user_tag(
    tag_input: CreateTagInputDto,
    current_user_id: Annotated[int, Depends(get_current_user_id)],
    db: Annotated[Session, Depends(get_db_session)]
):
    name_pt = tag_input.name_pt.strip() if tag_input.name_pt else None
    name_en = tag_input.name_en.strip() if tag_input.name_en else None

    # se um nome não for fornecido, usa o outro.
    final_pt = name_pt if name_pt else name_en
    final_en = name_en if name_en else name_pt

    try:
        # UC tags represent a user-owned curricular unit. Never reuse a global
        # or normal tag with the same visible name for this relationship.
        existing_tag = None if tag_input.is_uc else (db.exec(
            select(TagModel).where(
                TagModel.is_uc == False,
                or_(TagModel.name_pt.ilike(final_pt), TagModel.name_en.ilike(final_en)),
            )
        )).first()

        tag_to_associate: TagModel

        if not existing_tag:
            new_tag = TagModel(
                name_pt=final_pt,
                name_en=final_en,
                color=tag_input.color,
                is_global=not tag_input.is_uc,
                is_uc=tag_input.is_uc,
            )
            db.add(new_tag)
            db.flush()
            tag_to_associate = new_tag
        else:
            tag_to_associate = existing_tag

        # Verifica se esta tag já está associada ao utilizador
        user_tag_link = (db.exec(
            select(UserTagLink).where(
                UserTagLink.user_id == current_user_id,
                UserTagLink.tag_id == tag_to_associate.id
            )
        )).first()

        if user_tag_link:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"type": "TAG_ALREADY_EXISTS_FOR_USER", "field": "tag_name"}
            )
        
        new_user_tag_link = UserTagLink(user_id=current_user_id, tag_id=tag_to_associate.id, is_custom=True)
        db.add(new_user_tag_link)
        db.commit()
        db.refresh(tag_to_associate)
        db.refresh(new_user_tag_link)

        # Devolve um TagOutputDto com os novos campos
        return TagOutputDto(
            id=str(tag_to_associate.id),
            name_pt=tag_to_associate.name_pt,
            name_en=tag_to_associate.name_en,
            user_id=current_user_id,
            is_custom=new_user_tag_link.is_custom,
            color=tag_to_associate.color
        )
    
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        print(f"Erro ao criar tag '{final_pt}' para o utilizador {current_user_id}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Falha ao criar tag."
)
        
@router.put("/users/me/tags/{tag_id}", response_model=TagOutputDto)
def update_user_tag(
    tag_id: int,
    tag_input: UpdateTagInputDto,
    current_user_id: Annotated[int, Depends(get_current_user_id)],
    db: Annotated[Session, Depends(get_db_session)]
):
    #Verificar se a tag existe e se o utilizador tem permissão para a editar
    #esta query verifica se existe uma ligação entre o utilizador e a tag.
    user_tag_link = db.exec(select(UserTagLink).where(
        UserTagLink.user_id == current_user_id,
        UserTagLink.tag_id == tag_id
    )).first()

    if not user_tag_link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tag não encontrada ou sem permissão para editar.")

    #Se a permissão for válida, procura a tag principal para a atualizar.
    tag_to_update = db.get(TagModel, tag_id)
    if not tag_to_update:
        #para confirmar
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tag não encontrada.")

    if not user_tag_link.is_custom and not tag_to_update.is_uc:
        if (
            tag_input.name_pt is not None and tag_input.name_pt != tag_to_update.name_pt
        ) or (
            tag_input.name_en is not None and tag_input.name_en != tag_to_update.name_en
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Predefined tag names cannot be changed.",
            )

    try:
        if tag_to_update.is_uc:
            db.exec(select(UserModel.id).where(UserModel.id == current_user_id).with_for_update()).one()
            db.refresh(tag_to_update)
            # A curricular unit has one canonical name. UC tags are created with
            # the same value in both locales, so use PT first (EN as fallback)
            # and keep both tag labels aligned with the UC name.
            canonical_name = (tag_input.name_pt or tag_input.name_en or "").strip()
            if not canonical_name:
                raise HTTPException(status_code=422, detail="UC tag name cannot be empty.")

            linked_user_ids = db.exec(
                select(UserTagLink.user_id).where(UserTagLink.tag_id == tag_id)
            ).all()
            if any(linked_user_id != current_user_id for linked_user_id in linked_user_ids):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A shared UC tag cannot be renamed for only one user.",
                )

            old_name = tag_to_update.name_pt or tag_to_update.name_en
            if old_name and canonical_name != old_name:
                existing_tag = db.exec(
                    select(TagModel).join(UserTagLink, UserTagLink.tag_id == TagModel.id).where(
                        UserTagLink.user_id == current_user_id,
                        TagModel.id != tag_id,
                        TagModel.is_uc == True,
                        or_(TagModel.name_pt == canonical_name, TagModel.name_en == canonical_name),
                    )
                ).first()
                if existing_tag:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="A UC tag with this name already exists. Rename the curricular unit to reuse that tag.",
                    )
                curricular_units = db.exec(
                    select(STCurricularUnitModel).where(
                        STCurricularUnitModel.user_id == current_user_id,
                        STCurricularUnitModel.name == old_name,
                    )
                ).all()
                if curricular_units:
                    conflicting_units = db.exec(
                        select(STCurricularUnitModel).where(
                            STCurricularUnitModel.user_id == current_user_id,
                            STCurricularUnitModel.name == canonical_name,
                        )
                    ).all()
                    periods = {(unit.semester, unit.academic_year) for unit in curricular_units}
                    if any((unit.semester, unit.academic_year) in periods for unit in conflicting_units):
                        raise HTTPException(
                            status_code=status.HTTP_409_CONFLICT,
                            detail="A curricular unit with this name already exists.",
                        )

                    for curricular_unit in curricular_units:
                        move_uc_archive(
                            db, current_user_id,
                            (curricular_unit.name, curricular_unit.semester, curricular_unit.academic_year),
                            (canonical_name, curricular_unit.semester, curricular_unit.academic_year),
                        )
                        curricular_unit.name = canonical_name
                        db.add(curricular_unit)

            tag_to_update.name_pt = canonical_name
            tag_to_update.name_en = canonical_name
        else:
            # Keep normal user tags' existing bilingual values and behavior.
            if tag_input.name_pt is not None:
                tag_to_update.name_pt = tag_input.name_pt
            if tag_input.name_en is not None:
                tag_to_update.name_en = tag_input.name_en

        if tag_input.color is not None:
            tag_to_update.color = tag_input.color

        db.add(tag_to_update)
        db.commit()
        db.refresh(tag_to_update)
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    return TagOutputDto(
        id=str(tag_to_update.id),     
        name_pt=tag_to_update.name_pt,
        name_en=tag_to_update.name_en, 
        user_id=user_tag_link.user_id,  
        is_custom=user_tag_link.is_custom,
        color=tag_to_update.color,
        is_uc=tag_to_update.is_uc,
    )
class UpdateUserColorsDto(BaseModel):
    colors: List[str]

@router.put("/users/me/colors", status_code=status.HTTP_200_OK)
def update_user_custom_colors(
    dto: UpdateUserColorsDto,
    user_id: Annotated[int, Depends(get_current_user_id)],
    db: Annotated[Session, Depends(get_db_session)]
):
    """Atualiza a lista de cores personalizadas do utilizador."""
    user = db.get(UserModel, user_id)
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="User not found")
    
    user.custom_colors = dto.colors
    db.add(user)
    db.commit()
    
    return {"colors": user.custom_colors}

# 1. Cria um DTO para receber o nome
class UpdateDisplayNameDto(BaseModel):
    display_name: str

# 2. Cria a rota PUT
@router.put("/users/me/display-name")
def update_display_name(
    data: UpdateDisplayNameDto,
    user_id: Annotated[int, Depends(get_current_user_id)],
    db: Annotated[Session, Depends(get_db_session)]
):
    user_db = db.get(UserModel, user_id)
    if not user_db:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    
    # Atualiza o nome na BD
    user_db.display_name = data.display_name
    db.add(user_db)
    db.commit()
    
    return {"message": "Nome de exibição atualizado com sucesso", "display_name": data.display_name}
