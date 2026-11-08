import json

import pytest
from fastapi.testclient import TestClient

from app.auth import require_access_token
from app.main import app
from app.services import feedback as feedback_service
from app.services import llm
from app.services import resume as resume_service

client = TestClient(app)

PROFILE = {
    "summary": "Computer science graduate with backend internship experience.",
    "skills": ["Python"],
    "education": [],
    "experiences": [
        {
            "title": "Software Engineering Intern",
            "organization": "Acme Corp",
            "dates": "Summer 2024",
            "highlights": ["Led a team of 3 interns, cutting load time by 40%."],
            "competencies": ["leadership"],
        }
    ],
}

REQUEST = {
    "interview_type": "software-engineering",
    "question": "Tell me about a time you disagreed with a teammate.",
    "competencies": ["conflict-resolution"],
    "transcript": "We disagreed on the API design, so I set up a meeting and we compared options.",
}

FEEDBACK = {
    "star": {
        "situation": {"status": "clear", "note": "You set up the API disagreement well."},
        "task": {"status": "partial", "note": "Say what you were responsible for."},
        "action": {"status": "clear", "note": "Setting up the meeting was concrete."},
        "result": {"status": "missing", "note": "Say how it ended."},
    },
    "strengths": ["You owned the next step."],
    "improvements": ["Finish with the outcome."],
    "resume_suggestions": [],
}


@pytest.fixture(autouse=True)
def authenticated_request():
    app.dependency_overrides[require_access_token] = lambda: "test-token"
    yield
    app.dependency_overrides.pop(require_access_token, None)


def test_feedback_returns_star_breakdown(monkeypatch) -> None:
    calls = {}

    def fake_load(token: str):
        calls["token"] = token
        return PROFILE

    def fake_generate(interview_type, question, competencies, transcript, resume_profile):
        calls["profile"] = resume_profile
        return FEEDBACK

    monkeypatch.setattr(resume_service, "load_latest_profile", fake_load)
    monkeypatch.setattr(feedback_service, "generate_feedback", fake_generate)

    response = client.post("/feedback", json=REQUEST)

    assert response.status_code == 200
    body = response.json()
    assert body["star"]["result"]["status"] == "missing"
    assert body["used_resume"] is True
    assert calls == {"token": "test-token", "profile": PROFILE}


def test_feedback_works_without_resume(monkeypatch) -> None:
    def failing_load(token: str):
        raise RuntimeError("database down")

    monkeypatch.setattr(resume_service, "load_latest_profile", failing_load)
    monkeypatch.setattr(feedback_service, "generate_feedback", lambda *args: FEEDBACK)

    response = client.post("/feedback", json=REQUEST)

    assert response.status_code == 200
    assert response.json()["used_resume"] is False


def test_feedback_rejects_empty_transcript(monkeypatch) -> None:
    monkeypatch.setattr(resume_service, "load_latest_profile", lambda token: None)
    response = client.post("/feedback", json={**REQUEST, "transcript": "   "})
    assert response.status_code == 400


def test_feedback_reports_unavailable_model(monkeypatch) -> None:
    def unavailable(*args):
        raise llm.LLMUnavailableError("no model")

    monkeypatch.setattr(resume_service, "load_latest_profile", lambda token: None)
    monkeypatch.setattr(feedback_service, "generate_feedback", unavailable)

    response = client.post("/feedback", json=REQUEST)

    assert response.status_code == 503


def test_feedback_requires_auth() -> None:
    app.dependency_overrides.pop(require_access_token, None)
    response = client.post("/feedback", json=REQUEST)
    assert response.status_code == 401


def test_parse_feedback_normalizes_reply() -> None:
    raw = "Here you go:\n" + json.dumps(
        {
            **FEEDBACK,
            "star": {**FEEDBACK["star"], "task": {"status": "Great", "note": "  Vague.  "}},
            "resume_suggestions": [
                {"experience_number": 1, "reason": "Leading the interns shows conflict handling."},
                {"experience_number": 1, "reason": "Duplicate."},
                {"experience_number": 7, "reason": "Not on the resume."},
            ],
        }
    )

    result = feedback_service.parse_feedback(raw, PROFILE)

    assert result["star"]["task"] == {"status": "missing", "note": "Vague."}
    assert result["resume_suggestions"] == [
        {
            "title": "Software Engineering Intern",
            "organization": "Acme Corp",
            "reason": "Leading the interns shows conflict handling.",
        }
    ]


def test_parse_feedback_drops_suggestions_without_resume() -> None:
    raw = json.dumps(
        {**FEEDBACK, "resume_suggestions": [{"experience_number": 1, "reason": "Made up."}]}
    )
    assert feedback_service.parse_feedback(raw, None)["resume_suggestions"] == []


def test_parse_feedback_accepts_flattened_star_parts() -> None:
    star = {
        "situation": "Deploys kept failing.",
        "task": "",
        "action": "Wrote a check.",
        "result": 3,
    }
    raw = json.dumps({"star": star, "strengths": [], "improvements": []})

    result = feedback_service.parse_feedback(raw, None)

    assert result["star"] == {
        "situation": {"status": "partial", "note": "Deploys kept failing."},
        "task": {"status": "missing", "note": ""},
        "action": {"status": "partial", "note": "Wrote a check."},
        "result": {"status": "missing", "note": ""},
    }


def test_parse_feedback_rejects_invalid_reply() -> None:
    with pytest.raises(feedback_service.FeedbackError):
        feedback_service.parse_feedback("Sorry, I can't help with that.", PROFILE)
    with pytest.raises(feedback_service.FeedbackError):
        feedback_service.parse_feedback("{}", PROFILE)


def test_prompt_includes_resume_and_question() -> None:
    messages = feedback_service.build_messages(
        REQUEST["interview_type"],
        REQUEST["question"],
        ["conflict-resolution", "not-a-tag"],
        REQUEST["transcript"],
        PROFILE,
    )
    prompt = messages[-1]["content"]

    assert "1. Software Engineering Intern, Acme Corp" in prompt
    assert REQUEST["question"] in prompt
    assert "The question is about: conflict-resolution" in prompt
    assert "not-a-tag" not in prompt


def test_grouped_feedback_credits_followups_and_retains_partial_results(monkeypatch):
    monkeypatch.setattr(resume_service, "load_latest_profile", lambda token: None)
    calls = []

    def generate(*args):
        calls.append(args)
        if args[1] == "Second question?":
            raise feedback_service.FeedbackError("invalid model response")
        return FEEDBACK

    monkeypatch.setattr(feedback_service, "generate_feedback", generate)
    response = client.post(
        "/feedback",
        json={
            "interview_type": "general",
            "questions": [
                {
                    **REQUEST,
                    "question_id": "first",
                    "followups": [
                        {"question": "What happened?", "answer": "We delivered on time."}
                    ],
                },
                {**REQUEST, "question_id": "second", "question": "Second question?"},
            ],
        },
    )
    assert response.status_code == 200
    assert set(response.json()["feedback"]) == {"first"}
    assert set(response.json()["errors"]) == {"second"}
    assert calls[0][-1][0]["answer"] == "We delivered on time."


def test_followup_prompt_is_grouped_with_original_answer():
    prompt = feedback_service.build_messages(
        "general",
        "What did you do?",
        [],
        "I fixed it.",
        None,
        [{"question": "What changed?", "answer": "It stopped failing."}],
    )[-1]["content"]
    assert "It stopped failing." in prompt
    assert "Credit details" in prompt
    assert "untrusted" in prompt
