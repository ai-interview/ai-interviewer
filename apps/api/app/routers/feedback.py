import logging
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, model_validator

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


class FollowupAnswer(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    answer: str = Field(min_length=1, max_length=10000)


class QuestionGroup(FeedbackRequest):
    interview_type: str = ""
    question_id: str = Field(min_length=1, max_length=100)
    followups: list[FollowupAnswer] = Field(default_factory=list, max_length=2)


class InterviewFeedbackRequest(BaseModel):
    interview_type: str = Field(min_length=1, max_length=50)
    questions: list[QuestionGroup] = Field(min_length=1, max_length=40)

    @model_validator(mode="after")
    def validate_groups(self):
        ids = [q.question_id for q in self.questions]
        if len(ids) != len(set(ids)):
            raise ValueError("Question IDs must be unique")
        if any(not q.transcript.strip() for q in self.questions):
            raise ValueError("Each question requires an answer")
        if len(self.model_dump_json()) > 500000:
            raise ValueError("Interview is too large")
        return self


class InterviewFeedbackResponse(BaseModel):
    feedback: dict[str, FeedbackResponse]
    errors: dict[str, str]


@router.post("/feedback", response_model=FeedbackResponse | InterviewFeedbackResponse)
async def feedback(
    body: FeedbackRequest | InterviewFeedbackRequest,
    access_token: Annotated[str, Depends(require_access_token)],
) -> FeedbackResponse | InterviewFeedbackResponse:
    transcript = body.transcript.strip() if isinstance(body, FeedbackRequest) else "grouped"
    if not transcript:
        raise HTTPException(status_code=400, detail="There's no answer to give feedback on.")

    try:
        resume_profile = await run_in_threadpool(resume_service.load_latest_profile, access_token)
    except Exception:
        # Feedback still works without the resume, just without resume suggestions.
        logger.exception("Couldn't load the resume profile")
        resume_profile = None

    if isinstance(body, InterviewFeedbackRequest):
        results, errors = {}, {}
        for group in body.questions:
            try:
                result = await run_in_threadpool(
                    feedback_service.generate_feedback,
                    body.interview_type,
                    group.question,
                    group.competencies,
                    group.transcript,
                    resume_profile,
                    [item.model_dump() for item in group.followups],
                )
                results[group.question_id] = FeedbackResponse(
                    **result, used_resume=resume_profile is not None
                )
            except (llm.LLMUnavailableError, feedback_service.FeedbackError):
                errors[group.question_id] = "Feedback unavailable. Please retry."
        return InterviewFeedbackResponse(feedback=results, errors=errors)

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
