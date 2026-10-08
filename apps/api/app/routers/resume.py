from fastapi import APIRouter, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.config import get_settings
from app.services import resume as resume_service

router = APIRouter(tags=["resume"])


class ResumeParseResponse(BaseModel):
    text: str
    interview_type: str
    scores: dict[str, int]


@router.post("/parse-resume", response_model=ResumeParseResponse)
async def parse_resume(resume: UploadFile) -> ResumeParseResponse:
    data = await resume.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty upload.")
    if len(data) > get_settings().max_upload_mb * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Resume is too large.")

    try:
        text = await run_in_threadpool(resume_service.extract_text, data)
    except resume_service.ResumeParseError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e

    if not text:
        raise HTTPException(
            status_code=422,
            detail="No text found in this PDF. Scanned resumes aren't supported yet.",
        )

    interview_type, scores = resume_service.classify(text)
    return ResumeParseResponse(text=text, interview_type=interview_type, scores=scores)
