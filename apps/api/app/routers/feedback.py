import logging
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from app.auth import require_access_token
from app.services import feedback as feedback_service
from app.services import llm
from app.services import resume as resume_service

logger = logging.getLogger(__name__)
router = APIRouter(tags=["feedback"])


class FeedbackRequest(BaseModel):
    interview_type: str = Field(max_length=50)
    question: str = Field(min_length=1, max_length=500)
    competencies: list[str] = Field(default_factory=list, max_length=10)
    # Five minutes of speech is well under this.
    transcript: str = Field(max_length=10000)


class StarPart(BaseModel):
    status: Literal["clear", "partial", "missing"]
    note: str


class StarBreakdown(BaseModel):
    situation: StarPart
    task: StarPart
    action: StarPart
    result: StarPart


class ResumeSuggestion(BaseModel):
    title: str
    organization: str
    reason: str


class FeedbackResponse(BaseModel):
    star: StarBreakdown
    strengths: list[str]
    improvements: list[str]
    resume_suggestions: list[ResumeSuggestion]
    used_resume: bool


@router.post("/feedback", response_model=FeedbackResponse)
async def feedback(
    body: FeedbackRequest,
    access_token: Annotated[str, Depends(require_access_token)],
) -> FeedbackResponse:
    transcript = body.transcript.strip()
    if not transcript:
        raise HTTPException(status_code=400, detail="There's no answer to give feedback on.")

    try:
        resume_profile = await run_in_threadpool(resume_service.load_latest_profile, access_token)
    except Exception:
        # Feedback still works without the resume, just without resume suggestions.
        logger.exception("Couldn't load the resume profile")
        resume_profile = None

    try:
        result = await run_in_threadpool(
            feedback_service.generate_feedback,
            body.interview_type,
            body.question,
            body.competencies,
            transcript,
            resume_profile,
        )
    except (llm.LLMUnavailableError, feedback_service.FeedbackError) as exc:
        logger.exception("Feedback generation failed")
        raise HTTPException(
            status_code=503,
            detail="Feedback is temporarily unavailable. Please try again later.",
        ) from exc

    return FeedbackResponse(**result, used_resume=resume_profile is not None)
