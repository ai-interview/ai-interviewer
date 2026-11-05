import io
import json

import pytest
from docx import Document
from fastapi.testclient import TestClient

from app.auth import require_user_id
from app.main import app
from app.services import resume as resume_service

client = TestClient(app)

RESUME_TEXT = """Jordan Lee
Software Engineering Intern, Acme Corp, Summer 2024
Led a team of 3 interns to rebuild the billing dashboard, cutting load time by 40%.
B.S. Computer Science, State University, 2025"""

PROFILE = {
    "summary": "Computer science graduate with backend internship experience.",
    "skills": ["Python", "React"],
    "education": ["B.S. Computer Science, State University, 2025"],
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
    monkeypatch.setattr(
        resume_service,
        "analyze_with_llm",
        lambda text: {"interview_type": "sales", "profile": None},
    )

    response = client.post(
        "/parse-resume", files={"resume": ("cv.pdf", b"fake-pdf", "application/pdf")}
    )

    assert response.status_code == 200
    assert response.json() == {"text": "Resume text", "interview_type": "sales", "profile": None}


def test_parse_docx_resume_returns_llm_type(monkeypatch) -> None:
    monkeypatch.setattr(resume_service, "extract_docx_text", lambda data: "Resume text")
    monkeypatch.setattr(
        resume_service,
        "analyze_with_llm",
        lambda text: {"interview_type": "data-science", "profile": PROFILE},
    )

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
    assert response.json()["profile"] == PROFILE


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


def test_parse_analysis_reads_type_and_profile() -> None:
    raw = "Here you go:\n" + json.dumps(
        {"interview_type": "software-engineering", "profile": PROFILE}
    )

    analysis = resume_service.parse_analysis(raw, RESUME_TEXT)

    assert analysis == {"interview_type": "software-engineering", "profile": PROFILE}


def test_parse_analysis_keeps_type_from_cut_off_reply() -> None:
    raw = '{"interview_type": "data-science", "profile": {"summary": "Analyst who'

    analysis = resume_service.parse_analysis(raw, RESUME_TEXT)

    assert analysis == {"interview_type": "data-science", "profile": None}


def test_parse_analysis_defaults_unknown_type() -> None:
    analysis = resume_service.parse_analysis('{"interview_type": "astronaut"}', RESUME_TEXT)

    assert analysis == {"interview_type": "general", "profile": None}


def test_clean_profile_drops_invented_numbers_and_unknown_tags() -> None:
    raw = {
        "summary": "  Engineer\n with   internship experience. ",
        "skills": ["Python", None, ""],
        "experiences": [
            {
                "title": "Software Engineering Intern",
                "organization": None,
                "highlights": [
                    "Led a team of 3 interns, cutting load time by 40%.",
                    "Grew revenue by 250%.",
                ],
                "competencies": ["leadership", "charisma", "leadership"],
            },
            {"organization": "No title, so skipped"},
            "not an object",
        ],
    }

    profile = resume_service.clean_profile(raw, RESUME_TEXT)

    assert profile == {
        "summary": "Engineer with internship experience.",
        "skills": ["Python"],
        "education": [],
        "experiences": [
            {
                "title": "Software Engineering Intern",
                "organization": "",
                "dates": "",
                "highlights": ["Led a team of 3 interns, cutting load time by 40%."],
                "competencies": ["leadership"],
            }
        ],
    }


def test_clean_profile_rejects_empty_profile() -> None:
    assert resume_service.clean_profile({"skills": ["Python"]}, RESUME_TEXT) is None
    assert resume_service.clean_profile("not a profile", RESUME_TEXT) is None


def test_format_resume_context() -> None:
    assert resume_service.format_resume_context(PROFILE) == (
        "Summary: Computer science graduate with backend internship experience.\n"
        "Skills: Python, React\n"
        "Education: B.S. Computer Science, State University, 2025\n"
        "Experiences:\n"
        "1. Software Engineering Intern, Acme Corp (Summer 2024) [shows: leadership]\n"
        "   - Led a team of 3 interns, cutting load time by 40%."
    )
