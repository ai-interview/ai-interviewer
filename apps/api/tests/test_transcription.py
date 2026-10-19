import pytest
from fastapi.testclient import TestClient

from app.auth import require_user_id
from app.main import app
from app.services import transcription

client = TestClient(app)


@pytest.fixture(autouse=True)
def authenticated_request():
    app.dependency_overrides[require_user_id] = lambda: "test-user-id"
    yield
    app.dependency_overrides.pop(require_user_id, None)


def test_transcribe_returns_transcript(monkeypatch) -> None:
    def fake_transcribe(data: bytes) -> dict:
        assert data == b"fake-audio"
        return {
            "text": "I led a team of five.",
            "language": "en",
            "duration": 2.5,
            "segments": [{"start": 0.0, "end": 2.5, "text": "I led a team of five."}],
        }

    monkeypatch.setattr(transcription, "transcribe", fake_transcribe)

    response = client.post(
        "/transcribe", files={"audio": ("answer.webm", b"fake-audio", "audio/webm")}
    )

    assert response.status_code == 200
    assert response.json()["text"] == "I led a team of five."


def test_transcribe_rejects_empty_upload() -> None:
    response = client.post("/transcribe", files={"audio": ("answer.webm", b"", "audio/webm")})
    assert response.status_code == 400


def test_transcribe_reports_undecodable_audio(monkeypatch) -> None:
    def fake_transcribe(data: bytes) -> dict:
        raise transcription.AudioDecodeError("Invalid data found when processing input")

    monkeypatch.setattr(transcription, "transcribe", fake_transcribe)

    response = client.post(
        "/transcribe", files={"audio": ("answer.webm", b"not-audio", "audio/webm")}
    )

    assert response.status_code == 422


def test_transcribe_requires_auth() -> None:
    app.dependency_overrides.pop(require_user_id, None)

    response = client.post(
        "/transcribe", files={"audio": ("answer.webm", b"fake-audio", "audio/webm")}
    )

    assert response.status_code == 401
