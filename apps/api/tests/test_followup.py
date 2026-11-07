import json

from fastapi.testclient import TestClient

from app.auth import require_access_token
from app.main import app
from app.routers.followup import FollowupRequest
from app.services import followup, llm, resume

DATA = dict(
    interview_type="general",
    question="Describe a challenge?",
    latest_question="Describe a challenge?",
    transcript="I fixed the deployment.",
    competencies=["ownership"],
)


def test_generation_and_analysis_only(monkeypatch):
    result = dict(
        star={p: "partial" for p in followup.PARTS},
        followup="What changed afterwards?",
        target="result",
    )
    monkeypatch.setattr(llm, "generate", lambda *a, **k: json.dumps(result))
    assert followup.generate_followup(FollowupRequest(**DATA), None)["source"] == "llm"
    assert (
        followup.generate_followup(FollowupRequest(**DATA, generate_followup=False), None)[
            "followup"
        ]
        is None
    )


def test_invalid_and_duplicate_fallback(monkeypatch):
    for raw in [
        "{}",
        "not json",
        json.dumps(
            dict(
                star={p: "clear" for p in followup.PARTS}, followup=DATA["question"], target="depth"
            )
        ),
    ]:
        monkeypatch.setattr(llm, "generate", lambda *a, reply=raw, **k: reply)
        result = followup.generate_followup(FollowupRequest(**DATA), None)
        assert result["source"] == "fallback"
        assert result["star"] is None
        assert result["followup"] != DATA["question"]


def test_endpoint_auth_and_validation(monkeypatch):
    client = TestClient(app)
    assert client.post("/followup", json=DATA).status_code == 401
    app.dependency_overrides[require_access_token] = lambda: "token"
    try:
        monkeypatch.setattr(resume, "load_latest_profile", lambda token: None)
        monkeypatch.setattr(llm, "generate", lambda *a, **k: "{}")
        assert client.post("/followup", json=DATA).status_code == 200
        assert client.post("/followup", json={**DATA, "transcript": " "}).status_code == 422
        assert client.post("/followup", json={**DATA, "followup_index": 3}).status_code == 422
    finally:
        app.dependency_overrides.pop(require_access_token, None)


def test_timeout_returns_fallback_without_claiming_star(monkeypatch):
    import asyncio

    from app.routers import followup as route

    async def timeout(awaitable, **kwargs):
        awaitable.close()
        raise TimeoutError

    monkeypatch.setattr(route.asyncio, "wait_for", timeout)
    result = asyncio.run(route.followup(FollowupRequest(**DATA), "test-token"))
    assert result["source"] == "fallback"
    assert result["star"] is None
    assert result["followup"]


def test_followup_reports_model_failure_reason(monkeypatch):
    def unavailable(*args, **kwargs):
        raise llm.LLMUnavailableError("Unavailable", "model_load_failed")

    monkeypatch.setattr(llm, "generate", unavailable)
    result = followup.generate_followup(FollowupRequest(**DATA), None)
    assert result["reason"] == "model_load_failed"
    assert result["source"] == "fallback"


def test_nested_star_statuses_keep_personalized_question(monkeypatch):
    result = {
        "star": {p: {"status": "Partial"} for p in followup.PARTS},
        "followup": "How did you verify the deployment fix worked?",
        "target": "result",
    }
    monkeypatch.setattr(llm, "generate", lambda *a, **k: json.dumps(result))
    response = followup.generate_followup(FollowupRequest(**DATA), None)
    assert response["source"] == "llm"
    assert response["followup"] == result["followup"]
