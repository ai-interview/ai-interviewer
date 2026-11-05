import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.auth import require_user_id
from app.config import get_settings
from app.services import resume as resume_service

logger = logging.getLogger(__name__)
router = APIRouter(tags=["resume"])
PDF_MIME = "application/pdf"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


class ResumeExperience(BaseModel):
    title: str
    organization: str
    dates: str
    highlights: list[str]
    competencies: list[str]


class ResumeProfile(BaseModel):
    summary: str
    skills: list[str]
    education: list[str]
    experiences: list[ResumeExperience]


class ResumeParseResponse(BaseModel):
    text: str
    interview_type: str
    profile: ResumeProfile | None


def is_docx(resume: UploadFile) -> bool:
    return resume.content_type == DOCX_MIME or (resume.filename or "").lower().endswith(".docx")


@router.post("/parse-resume", response_model=ResumeParseResponse)
async def parse_resume(
    resume: UploadFile,
    _user_id: Annotated[str, Depends(require_user_id)],
) -> ResumeParseResponse:
    data = await resume.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty upload.")
    if len(data) > get_settings().max_upload_mb * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Resume is too large.")
    if resume.content_type != PDF_MIME and not is_docx(resume):
        raise HTTPException(status_code=415, detail="Please upload a PDF or DOCX resume.")

    try:
        extract = (
            resume_service.extract_docx_text if is_docx(resume) else resume_service.extract_pdf_text
        )
        text = await run_in_threadpool(extract, data)
    except resume_service.ResumeParseError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    if not text:
        raise HTTPException(
            status_code=422,
            detail="No readable text was found in this resume.",
        )

    try:
        analysis = await run_in_threadpool(resume_service.analyze_with_llm, text)
    except resume_service.ResumeClassificationError as exc:
        # The user sees a generic message, so keep the real cause in the server log.
        logger.exception("Resume analysis failed")
        raise HTTPException(
            status_code=503,
            detail="Resume analysis is temporarily unavailable. Please try again later.",
        ) from exc

    return ResumeParseResponse(text=text, **analysis)
