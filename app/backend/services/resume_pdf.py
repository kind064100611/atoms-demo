"""One-page PDF export for the résumé builder using PyMuPDF's HTML box."""

import html
import logging
from typing import Dict, List, Optional

import fitz

logger = logging.getLogger(__name__)

PAGE_WIDTH = 595.0  # A4
PAGE_HEIGHT = 842.0
MARGIN = 44.0
CONTENT_RECT = fitz.Rect(MARGIN, MARGIN, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - MARGIN)

FONT_FILES = {
    "LiberationSerif-Regular.ttf": "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf",
    "LiberationSerif-Bold.ttf": "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf",
    "LiberationSerif-Italic.ttf": "/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf",
    "LiberationSans-Regular.ttf": "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "LiberationSans-Bold.ttf": "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "wqy-zenhei.ttc": "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
}

INK = "#1c2430"
MUTED = "#56616f"
ACCENT = "#c4501e"
RULE = "#d8d2c6"


class PdfOverflowError(Exception):
    """Raised when the résumé cannot fit on one page."""


def _esc(value: Optional[str]) -> str:
    return html.escape((value or "").strip(), quote=True)


def _font_face_css() -> str:
    return """
@font-face { font-family: 'SerifBody'; src: url('LiberationSerif-Regular.ttf'); }
@font-face { font-family: 'SerifBody'; src: url('LiberationSerif-Bold.ttf'); font-weight: bold; }
@font-face { font-family: 'SerifBody'; src: url('LiberationSerif-Italic.ttf'); font-style: italic; }
@font-face { font-family: 'SansBody'; src: url('LiberationSans-Regular.ttf'); }
@font-face { font-family: 'SansBody'; src: url('LiberationSans-Bold.ttf'); font-weight: bold; }
@font-face { font-family: 'CJKBody'; src: url('wqy-zenhei.ttc'); }
"""


def _base_css(font_stack: str, size: float) -> str:
    return f"""
{_font_face_css()}
* {{ font-family: {font_stack}; }}
body {{ font-size: {size}pt; color: {INK}; line-height: 1.32; }}
p {{ margin: 0 0 3pt 0; }}
ul {{ margin: 1pt 0 4pt 0; padding-left: 12pt; }}
li {{ margin: 0 0 1.5pt 0; }}
"""


def _contact_line(contact: Dict[str, str]) -> str:
    parts = [contact.get("email", ""), contact.get("phone", ""), contact.get("location", ""), contact.get("website", "")]
    return "  &nbsp;·&nbsp;  ".join(_esc(p) for p in parts if p)


def _sections_html(resume: Dict, layout: str) -> str:
    blocks: List[str] = []
    for section in resume.get("sections", []):
        title = _esc(section.get("title"))
        if layout == "classic":
            blocks.append(f'<p class="sec"><b>{title.upper()}</b></p>')
        elif layout == "modern":
            blocks.append(f'<p class="sec"><b>{title}</b></p>')
        else:
            blocks.append(f'<p class="sec">{title.upper()}</p>')

        if section.get("kind") == "skills":
            skills = section.get("skills", [])
            if layout == "modern":
                blocks.append("<p>" + " &nbsp;·&nbsp; ".join(_esc(s) for s in skills) + "</p>")
            else:
                blocks.append("<p>" + ", ".join(_esc(s) for s in skills) + "</p>")
            continue

        for item in section.get("items", []):
            title = _esc(item.get("title"))
            subtitle = _esc(item.get("subtitle"))
            meta = _esc(item.get("meta"))
            head = f"<b>{title}</b>"
            if subtitle:
                head += f" — {subtitle}"
            if meta:
                head += f' <span class="meta">{meta}</span>'
            blocks.append(f'<p class="item">{head}</p>')
            bullets = item.get("bullets", [])
            if bullets:
                lis = "".join(f"<li>{_esc(b)}</li>" for b in bullets)
                blocks.append(f"<ul>{lis}</ul>")
    return "\n".join(blocks)


def build_html(resume: Dict, contact: Dict[str, str], layout: str) -> str:
    name = _esc(resume.get("name"))
    headline = _esc(resume.get("headline"))
    summary = _esc(resume.get("summary"))
    contact_html = _contact_line(contact or {})
    body = _sections_html(resume, layout)

    if layout == "classic":
        css = _base_css("'SerifBody', 'CJKBody', serif", 10.2) + f"""
.name {{ font-size: 21pt; font-weight: bold; text-align: center; margin: 0; }}
.headline {{ text-align: center; color: {MUTED}; font-size: 10.5pt; font-style: italic; margin: 2pt 0 3pt 0; }}
.contact {{ text-align: center; color: {MUTED}; font-size: 8.8pt; margin: 0 0 6pt 0; }}
.summary {{ font-size: 9.8pt; margin: 0 0 6pt 0; }}
.sec {{ font-size: 9.8pt; letter-spacing: 1.2pt; margin: 9pt 0 3pt 0; padding-bottom: 1.5pt; border-bottom: 0.8pt solid {INK}; }}
.item {{ font-size: 9.9pt; margin: 3pt 0 1pt 0; }}
.meta {{ color: {MUTED}; font-size: 9pt; }}
ul {{ font-size: 9.6pt; }}
"""
        header = f'<p class="name">{name or "&nbsp;"}</p>'
        if headline:
            header += f'<p class="headline">{headline}</p>'
        if contact_html:
            header += f'<p class="contact">{contact_html}</p>'
        summary_html = f'<p class="summary">{summary}</p>' if summary else ""
        inner = header + summary_html + body

    elif layout == "modern":
        css = _base_css("'SansBody', 'CJKBody', sans-serif", 9.6) + f"""
.name {{ font-size: 22pt; font-weight: bold; margin: 0; color: {INK}; }}
.headline {{ font-size: 10.5pt; color: {ACCENT}; margin: 2pt 0 3pt 0; }}
.contact {{ font-size: 8.8pt; color: {MUTED}; margin: 0 0 6pt 0; }}
.summary {{ font-size: 9.5pt; color: {INK}; margin: 0 0 6pt 0; }}
.sec {{ font-size: 10pt; font-weight: bold; color: {INK}; margin: 10pt 0 3pt 0; padding-bottom: 2pt; border-bottom: 1.6pt solid {ACCENT}; }}
.item {{ font-size: 9.5pt; margin: 3pt 0 1pt 0; }}
.meta {{ color: {MUTED}; font-size: 8.6pt; }}
ul {{ font-size: 9.3pt; }}
"""
        inner = f'<p class="name">{name or "&nbsp;"}</p>'
        if headline:
            inner += f'<p class="headline">{headline}</p>'
        if contact_html:
            inner += f'<p class="contact">{contact_html}</p>'
        if summary:
            inner += f'<p class="summary">{summary}</p>'
        inner += body

    else:  # editorial
        css = _base_css("'SerifBody', 'CJKBody', serif", 9.8) + f"""
.name {{ font-size: 27pt; font-weight: bold; margin: 0; letter-spacing: -0.4pt; }}
.headline {{ font-size: 11pt; font-style: italic; color: {MUTED}; margin: 3pt 0 2pt 0; }}
.contact {{ font-size: 8.6pt; color: {MUTED}; margin: 0 0 7pt 0; }}
.summary {{ font-size: 10pt; margin: 0 0 7pt 0; }}
.sec {{ font-size: 8.6pt; letter-spacing: 2pt; color: {ACCENT}; margin: 11pt 0 3pt 0; padding-bottom: 2pt; border-bottom: 0.6pt solid {RULE}; }}
.item {{ font-size: 9.8pt; margin: 3pt 0 1pt 0; }}
.meta {{ color: {MUTED}; font-size: 8.8pt; }}
ul {{ font-size: 9.4pt; }}
"""
        inner = f'<p class="name">{name or "&nbsp;"}</p>'
        if headline:
            inner += f'<p class="headline">{headline}</p>'
        if contact_html:
            inner += f'<p class="contact">{contact_html}</p>'
        if summary:
            inner += f'<p class="summary">{summary}</p>'
        inner += body

    return f"<html><head><style>{css}</style></head><body>{inner}</body></html>"


def _archive() -> fitz.Archive:
    archive = fitz.Archive()
    for name, path in FONT_FILES.items():
        try:
            with open(path, "rb") as handle:
                archive.add(handle.read(), name)
        except OSError:
            logger.warning("Font file unavailable: %s", name)
    return archive


def render_pdf(resume: Dict, contact: Dict[str, str], layout: str) -> bytes:
    """Render the résumé into a single-page selectable-text PDF."""
    html_doc = build_html(resume, contact, layout)
    archive = _archive()
    doc = fitz.open()
    page = doc.new_page(width=PAGE_WIDTH, height=PAGE_HEIGHT)

    spare, scale = page.insert_htmlbox(CONTENT_RECT, html_doc, archive=archive, scale_low=1)
    if spare < 0 or scale < 1:
        page = doc.load_page(0)
        doc.delete_page(0)
        page = doc.new_page(width=PAGE_WIDTH, height=PAGE_HEIGHT)
        spare, scale = page.insert_htmlbox(CONTENT_RECT, html_doc, archive=archive, scale_low=0.9)
        if spare < 0 or scale < 0.9:
            doc.close()
            raise PdfOverflowError("content does not fit on one page")

    text = page.get_text().strip()
    if not text:
        doc.close()
        raise PdfOverflowError("rendered page has no text")

    data = doc.tobytes(garbage=3, deflate=True)
    doc.close()
    return data
