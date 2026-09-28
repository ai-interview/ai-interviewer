import subprocess
import threading
from functools import lru_cache

import numpy as np

from app.config import get_settings

SAMPLE_RATE = 16_000  # Whisper expects 16 kHz mono audio

# Whisper models aren't safe to run concurrently; serialize access.
_model_lock = threading.Lock()


class AudioDecodeError(Exception):
    """Raised when FFmpeg can't decode the uploaded recording."""


@lru_cache
def get_model():
    import whisper  # imported lazily so the API starts fast and tests don't need torch

    return whisper.load_model(get_settings().whisper_model)


def decode_audio(data: bytes) -> np.ndarray:
    """Decode any browser recording (webm/ogg/mp4/wav) into 16 kHz mono float32 samples."""
    cmd = [
        get_settings().ffmpeg_path,
        "-nostdin",
        "-loglevel",
        "error",
        "-i",
        "pipe:0",
        "-f",
        "s16le",
        "-ac",
        "1",
        "-ar",
        str(SAMPLE_RATE),
        "pipe:1",
    ]
    try:
        result = subprocess.run(cmd, input=data, capture_output=True, check=True)
    except FileNotFoundError as e:
        raise AudioDecodeError(f"FFmpeg not found at '{cmd[0]}'. Set FFMPEG_PATH.") from e
    except OSError as e:
        raise AudioDecodeError(f"Could not run FFmpeg at '{cmd[0]}': {e}") from e
    except subprocess.CalledProcessError as e:
        raise AudioDecodeError(e.stderr.decode(errors="ignore").strip()) from e

    return np.frombuffer(result.stdout, np.int16).astype(np.float32) / 32768.0


def transcribe(data: bytes) -> dict:
    audio = decode_audio(data)
    duration = len(audio) / SAMPLE_RATE
    if duration == 0:
        return {"text": "", "language": None, "duration": 0.0, "segments": []}

    with _model_lock:
        result = get_model().transcribe(audio, fp16=False)

    return {
        "text": result["text"].strip(),
        "language": result.get("language"),
        "duration": round(duration, 2),
        "segments": [
            {"start": s["start"], "end": s["end"], "text": s["text"].strip()}
            for s in result["segments"]
        ],
    }
