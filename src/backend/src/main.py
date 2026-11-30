import os
import logging
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from exception import AlreadyExistsException, InvalidDate, InvalidInputException, NotFoundException, NotAvailableScheduleBlockCollision, UsernameAlreadyExistsException
from router import u_lisboa_auth
from router.academic_challenge import academic_challenge
from router.commons import common
from router.gamification.badges import router as gamification_router
from repository.sql.models import models
from fastapi.middleware.cors import CORSMiddleware
from router import tags
from router.auth import auth as auth_router
from repository.sql.models.database import create_db_and_tables ,seed_all_data
from router.study_tracker import study_tracker
import uvicorn
from dotenv import load_dotenv
load_dotenv()

app = FastAPI()
app.include_router(auth_router.router)

@app.on_event("startup")
def on_startup():
    create_db_and_tables()
    seed_all_data()
    
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# CORS
dev_mode = os.getenv("APP_ENV", "production").lower() == "development"
if dev_mode:
    origins = [
        f"http://{host}:{port}"
        for host in ("localhost", "127.0.0.1", "[::1]")
        for port in (3000, 3001, 3002, 3003, 5073, 5173, 5273)
    ]
else:
    origins = [
        "https://acedemic.studentlife.ulisboa.pt",
    ]

if os.getenv("CORS_ORIGINS"):
    origins = [
        origin.strip()
        for origin in os.environ["CORS_ORIGINS"].split(",")
        if origin.strip()
    ]
if "*" in origins:
    raise ValueError("CORS_ORIGINS must contain explicit origins, not '*'.")

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(common.router)
app.include_router(gamification_router) 
app.include_router(academic_challenge.router)
app.include_router(study_tracker.router)
app.include_router(tags.router)
# app.include_router(u_lisboa_auth.router)

@app.exception_handler(NotFoundException)
async def not_found_exception_handler(request: Request, exc: NotFoundException):
    return JSONResponse(
        status_code=404,
        content={"error": f"Not Found: {exc.user_id}"},
    )
    
@app.exception_handler(UsernameAlreadyExistsException)
async def username_already_exists_exception_handler(request: Request, exc: UsernameAlreadyExistsException):
    return JSONResponse(
        status_code=409,
        content={"error": f"Username already taken!"},
    )

@app.exception_handler(NotAvailableScheduleBlockCollision)
async def not_available_schedule_block_collision_exception_handler(request: Request, exc: NotAvailableScheduleBlockCollision):
    return JSONResponse(
        status_code=409, # Conflict
        content={"error": "Event collides with an existent not-available schedule block"},
    )

@app.exception_handler(AlreadyExistsException)
async def already_exists_exception_handler(request: Request, exc: AlreadyExistsException):
    return JSONResponse(
        status_code=409, # Conflict
        content={"error": "Resource already exists"},
    )

@app.exception_handler(InvalidDate)
async def invalid_date_exception_handler(request: Request, exc: InvalidDate):
    return JSONResponse(
        status_code=400, # Conflict
        content={"error": "Date is invalid"},
    )

@app.exception_handler(InvalidInputException)
async def invalid_input_exception_handler(request: Request, exc: InvalidInputException):
    return JSONResponse(status_code=400, content={"error": str(exc)})

if __name__ == "__main__":
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)