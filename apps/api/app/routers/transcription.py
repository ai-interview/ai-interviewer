from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.auth import require_user_id
from app.config import get_settings
from app.services import transcription

router = APIRouter(tags=["transcription"])


class Segment(BaseModel):
    start: float
    end: float
    text: str


class TranscriptionResponse(BaseModel):
    text: str
    language: str | None
    duration: float
    segments: list[Segment]


@router.post("/transcribe", response_model=TranscriptionResponse)
async def transcribe(
    audio: UploadFile,
    _user_id: Annotated[str, Depends(require_user_id)],
) -> TranscriptionResponse:
    data = await audio.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty audio upload.")
    if len(data) > get_settings().max_upload_mb * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Recording is too large.")

    try:
        # Whisper is CPU-heavy and blocking; keep it off the event loop.
        result = await run_in_threadpool(transcription.transcribe, data)
    except transcription.AudioDecodeError as e:
        raise HTTPException(status_code=422, detail=f"Could not decode audio: {e}") from e

    return TranscriptionResponse(**result)
