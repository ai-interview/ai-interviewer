from contextlib import asynccontextmanager
from threading import Thread

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import feedback, followup, health, resume, transcription
from app.services import llm

settings = get_settings()


@asynccontextmanager
async def lifespan(app):
    if settings.llm_warmup:
        Thread(target=llm.warmup, daemon=True).start()
    yield


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(transcription.router)
app.include_router(resume.router)
app.include_router(feedback.router)

app.include_router(followup.router)
