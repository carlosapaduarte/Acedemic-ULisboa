from pydantic import BaseModel
from typing import Literal, Optional

class LoginInputDto(BaseModel):
    username: str
    password: str
    
class CreateUserInputDto(BaseModel):
    username: str
    password: str

class SetUserAvatarDto(BaseModel):
    avatarFilename: str

class TutorialProgressInputDto(BaseModel):
    tutorial_key: str

class ResetTutorialInputDto(BaseModel):
    application: Literal["tracker", "challenge"]