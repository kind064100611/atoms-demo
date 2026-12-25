from typing import List, Literal, Optional

from pydantic import BaseModel, Field

Layout = Literal["classic", "modern", "editorial"]


class BuildResumeRequest(BaseModel):
    notes: str = Field(min_length=1, max_length=6000)
    selected_layout: Optional[Layout] = None


class AnswerItem(BaseModel):
    question: str = Field(max_length=500)
    answer: str = Field(max_length=1500)


class AnswerRequest(BaseModel):
    draft_id: int
    access_token: str = Field(min_length=16, max_length=256)
    answers: List[AnswerItem] = Field(min_length=1, max_length=3)


class DraftTokenRequest(BaseModel):
    draft_id: int
    access_token: str = Field(min_length=16, max_length=256)


class UpdateDraftRequest(DraftTokenRequest):
    resume: Optional[dict] = None
    contact: Optional[dict] = None
    selected_layout: Optional[Literal["classic", "modern", "editorial", "all"]] = None


class CheckoutRequest(DraftTokenRequest):
    pass


class VerifyRequest(DraftTokenRequest):
    session_id: str = Field(min_length=8, max_length=200)


from uuid import UUID


class ExportRequest(DraftTokenRequest):
    export_id: Optional[UUID] = None
    layout: Layout


def validate_contact(raw: Optional[dict]) -> dict:
    """Keep only the four allowed contact fields, bounded in length."""
    allowed = {"email": 160, "phone": 60, "location": 120, "website": 200}
    if not raw or not isinstance(raw, dict):
        return {"email": "", "phone": "", "location": "", "website": ""}
    result = {}
    for key, limit in allowed.items():
        value = raw.get(key, "")
        if not isinstance(value, str):
            value = ""
        result[key] = value.strip()[:limit]
    return result


def validate_resume_doc(raw: object) -> dict:
    """Validate and normalize a structured résumé document."""
    if not isinstance(raw, dict):
        raise ValueError("resume must be an object")

    def text(value: object, limit: int, required: bool = False) -> str:
        if value is None:
            value = ""
        if not isinstance(value, str):
            raise ValueError("text fields must be strings")
        cleaned = " ".join(value.replace("\r", " ").replace("\n", " ").split())
        if required and not cleaned:
            raise ValueError("required text field is empty")
        return cleaned[:limit]

    name = text(raw.get("name"), 120)
    headline = text(raw.get("headline"), 180)
    summary = text(raw.get("summary"), 900)
    sections_raw = raw.get("sections")
    if not isinstance(sections_raw, list) or not 1 <= len(sections_raw) <= 10:
        raise ValueError("sections must contain 1 to 10 items")

    sections = []
    for section in sections_raw:
        if not isinstance(section, dict):
            raise ValueError("section must be an object")
        title = text(section.get("title"), 80, required=True)
        kind = section.get("kind")
        if kind not in ("entries", "skills"):
            raise ValueError("section kind must be entries or skills")
        if kind == "skills":
            skills_raw = section.get("skills")
            if not isinstance(skills_raw, list):
                raise ValueError("skills must be an array")
            skills = [text(s, 60) for s in skills_raw[:40]]
            skills = [s for s in skills if s]
            if not skills:
                raise ValueError("skills section must contain at least one skill")
            sections.append({"title": title, "kind": "skills", "skills": skills})
            continue

        items_raw = section.get("items")
        if not isinstance(items_raw, list) or not 1 <= len(items_raw) <= 12:
            raise ValueError("entries section must contain 1 to 12 items")
        items = []
        for item in items_raw:
            if not isinstance(item, dict):
                raise ValueError("item must be an object")
            item_title = text(item.get("title"), 140, required=True)
            subtitle = text(item.get("subtitle"), 140)
            meta = text(item.get("meta"), 120)
            bullets_raw = item.get("bullets", [])
            if not isinstance(bullets_raw, list):
                raise ValueError("bullets must be an array")
            bullets = [text(b, 420) for b in bullets_raw[:8]]
            bullets = [b for b in bullets if b]
            items.append({"title": item_title, "subtitle": subtitle, "meta": meta, "bullets": bullets})
        sections.append({"title": title, "kind": "entries", "items": items})

    return {"name": name, "headline": headline, "summary": summary, "sections": sections}
