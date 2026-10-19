import io

import pytest
from docx import Document
from fastapi.testclient import TestClient

from app.auth import require_user_id
from app.main import app
from app.services import resume as resume_service

client = TestClient(app)


@pytest.fixture(autouse=True)
def authenticated_request():
    app.dependency_overrides[require_user_id] = lambda: "test-user-id"
    yield
    app.dependency_overrides.pop(require_user_id, None)


def test_extract_docx_text_reads_paragraphs_and_tables() -> None:
    document = Document()
    document.add_paragraph("Built APIs in Python")
    table = document.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "Skills"
    table.cell(0, 1).text = "React"
    content = io.BytesIO()
    document.save(content)

    text = resume_service.extract_docx_text(content.getvalue())

    assert "Built APIs in Python" in text
    assert "Skills | React" in text


def test_parse_pdf_resume_returns_llm_type(monkeypatch) -> None:
    monkeypatch.setattr(resume_service, "extract_pdf_text", lambda data: "Resume text")
    monkeypatch.setattr(resume_service, "classify_with_llm", lambda text: "sales")

    response = client.post(
        "/parse-resume", files={"resume": ("cv.pdf", b"fake-pdf", "application/pdf")}
    )

    assert response.status_code == 200
    assert response.json() == {"text": "Resume text", "interview_type": "sales"}


def test_parse_docx_resume_returns_llm_type(monkeypatch) -> None:
    monkeypatch.setattr(resume_service, "extract_docx_text", lambda data: "Resume text")
    monkeypatch.setattr(resume_service, "classify_with_llm", lambda text: "data-science")

    response = client.post(
        "/parse-resume",
        files={
            "resume": (
                "cv.docx",
                b"fake-docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )

    assert response.status_code == 200
    assert response.json()["interview_type"] == "data-science"


def test_parse_resume_rejects_unsupported_upload() -> None:
    response = client.post(
        "/parse-resume", files={"resume": ("cv.txt", b"plain text", "text/plain")}
    )

    assert response.status_code == 415


def test_parse_resume_rejects_empty_upload() -> None:
    response = client.post("/parse-resume", files={"resume": ("cv.pdf", b"", "application/pdf")})

    assert response.status_code == 400


def test_parse_resume_reports_unreadable_pdf() -> None:
    response = client.post(
        "/parse-resume", files={"resume": ("cv.pdf", b"not-a-pdf", "application/pdf")}
    )

    assert response.status_code == 422


def test_parse_resume_requires_auth() -> None:
    app.dependency_overrides.pop(require_user_id, None)

    response = client.post(
        "/parse-resume", files={"resume": ("cv.pdf", b"fake-pdf", "application/pdf")}
    )

    assert response.status_code == 401
