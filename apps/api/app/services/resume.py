import io
import re

import pdfplumber

DEFAULT_TYPE = "general"

# Placeholder classifier: counts distinct keywords per interview type.
# Phase 3 replaces this with an LLM call. The ids must match
# apps/web/src/lib/interviewTypes.ts.
INTERVIEW_TYPE_KEYWORDS: dict[str, list[str]] = {
    "software-engineering": [
        "python",
        "java",
        "javascript",
        "typescript",
        "react",
        "node.js",
        "api",
        "backend",
        "frontend",
        "docker",
        "kubernetes",
        "aws",
        "git",
        "microservices",
        "algorithms",
        "software engineer",
        "ci/cd",
    ],
    "data-science": [
        "machine learning",
        "data science",
        "pandas",
        "numpy",
        "tensorflow",
        "pytorch",
        "statistics",
        "regression",
        "nlp",
        "deep learning",
        "data analysis",
        "tableau",
        "sql",
    ],
    "product-management": [
        "product manager",
        "product management",
        "roadmap",
        "stakeholders",
        "user research",
        "product strategy",
        "kpi",
        "okr",
        "backlog",
        "prioritization",
        "go-to-market",
        "a/b testing",
    ],
    "design": [
        "figma",
        "ux",
        "ui",
        "user experience",
        "wireframes",
        "prototyping",
        "design system",
        "usability",
        "sketch",
        "adobe",
    ],
    "marketing": [
        "seo",
        "campaign",
        "social media",
        "content marketing",
        "brand",
        "google analytics",
        "email marketing",
        "copywriting",
        "marketing",
    ],
    "sales": [
        "quota",
        "pipeline",
        "crm",
        "salesforce",
        "prospecting",
        "account executive",
        "revenue",
        "cold calling",
        "business development",
        "negotiation",
    ],
    "finance": [
        "financial modeling",
        "valuation",
        "budgeting",
        "forecasting",
        "accounting",
        "investment banking",
        "equity research",
        "excel",
        "audit",
        "cfa",
    ],
}


class ResumeParseError(Exception):
    """Raised when the uploaded resume can't be read."""


def extract_text(data: bytes) -> str:
    try:
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            pages = [page.extract_text() or "" for page in pdf.pages]
    except Exception as e:  # pdfplumber raises many different error types
        raise ResumeParseError("This doesn't look like a readable PDF.") from e
    return "\n".join(pages).strip()


def _contains(text: str, keyword: str) -> bool:
    return re.search(rf"(?<![a-z0-9]){re.escape(keyword)}(?![a-z0-9])", text) is not None


def classify(text: str) -> tuple[str, dict[str, int]]:
    lowered = text.lower()
    scores = {
        interview_type: sum(_contains(lowered, keyword) for keyword in keywords)
        for interview_type, keywords in INTERVIEW_TYPE_KEYWORDS.items()
    }
    best = max(scores, key=lambda t: scores[t])
    return (best if scores[best] > 0 else DEFAULT_TYPE), scores
