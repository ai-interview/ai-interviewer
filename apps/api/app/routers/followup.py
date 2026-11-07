import asyncio
import logging
from time import monotonic
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, model_validator

from app.auth import require_access_token
from app.config import get_settings
from app.services import followup as service
from app.services import resume

router = APIRouter(tags=["followup"])
Text = Annotated[str, Field(min_length=1, max_length=500)]


class Turn(BaseModel):
    question: Text
    answer: str = Field(min_length=1, max_length=10000)


class FollowupRequest(BaseModel):
    interview_type: str = Field(min_length=1, max_length=50)
    question: Text
    latest_question: Text
    competencies: list[str] = Field(default_factory=list, max_length=10)
    transcript: str = Field(min_length=1, max_length=10000)
    history: list[Turn] = Field(default_factory=list, max_length=20)
    excluded_questions: list[Text] = Field(default_factory=list, max_length=50)
    followup_index: int = Field(default=1, ge=1, le=2)
    generate_followup: bool = True

    @model_validator(mode="after")
    def validate_content(self):
        if not self.transcript.strip():
            raise ValueError("An answer is required")
        if len(self.model_dump_json()) > 30000:
            raise ValueError("Interview context is too large")
        return self


class FollowupResponse(BaseModel):
    star: dict[str, Literal["clear", "partial", "missing"]] | None
    followup: str | None
    target: Literal["situation", "task", "action", "result", "depth", "resume"]
    source: Literal["llm", "fallback"]
    used_resume: bool
    reason: str | None = None


@router.post("/followup", response_model=FollowupResponse)
async def followup(
    body: FollowupRequest, access_token: Annotated[str, Depends(require_access_token)]
):
    started = monotonic()
    phase = "resume lookup"

    async def run():
        nonlocal phase
        try:
            profile = await asyncio.wait_for(
                run_in_threadpool(resume.load_latest_profile, access_token), timeout=3
            )
        except Exception:
            logging.getLogger(__name__).warning("Resume unavailable for follow-up")
            profile = None
        phase = "model loading / queue / generation"
        return await run_in_threadpool(service.generate_followup, body, profile)

    try:
        return await asyncio.wait_for(run(), timeout=get_settings().followup_timeout_sec)
    except TimeoutError:
        logging.getLogger(__name__).warning(
            "Follow-up deadline reached after %.1fs during %s; returning fallback",
            monotonic() - started,
            phase,
        )
        return service.fallback_followup(body, "request_timeout")
