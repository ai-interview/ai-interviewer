from fastapi.testclient import TestClient

from app.main import app
from app.services import resume as resume_service

client = TestClient(app)


def test_classify_picks_best_match() -> None:
    text = "Built REST APIs in Python and React. Deployed with Docker on AWS."
    interview_type, scores = resume_service.classify(text)
    assert interview_type == "software-engineering"
    assert scores["software-engineering"] > scores["sales"]


def test_classify_falls_back_to_general() -> None:
    interview_type, _ = resume_service.classify("Enjoys hiking and baking bread.")
    assert interview_type == "general"


def test_parse_resume_returns_type(monkeypatch) -> None:
    monkeypatch.setattr(resume_service, "extract_text", lambda data: "Salesforce pipeline quota")

    response = client.post(
        "/parse-resume", files={"resume": ("cv.pdf", b"fake-pdf", "application/pdf")}
    )

    assert response.status_code == 200
    assert response.json()["interview_type"] == "sales"


def test_parse_resume_rejects_empty_upload() -> None:
    response = client.post("/parse-resume", files={"resume": ("cv.pdf", b"", "application/pdf")})
    assert response.status_code == 400


def test_parse_resume_reports_unreadable_pdf() -> None:
    response = client.post(
        "/parse-resume", files={"resume": ("cv.pdf", b"not-a-pdf", "application/pdf")}
    )
    assert response.status_code == 422
