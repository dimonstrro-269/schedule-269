#!/usr/bin/env python3
"""Import only group 269 from the official NKT schedule page.

The importer deliberately fails closed: if it cannot identify the group column
and lesson rows confidently, it skips the PDF instead of guessing.
"""
from __future__ import annotations

import os
import re
import sys
from datetime import date, datetime
from urllib.parse import urljoin
from zoneinfo import ZoneInfo

import fitz
import requests
from bs4 import BeautifulSoup

SOURCE_PAGE = "https://nkt-nsk.ru/raspisanie_zaniati.html"
TIME_ZONE = ZoneInfo("Asia/Novosibirsk")
MONTHS = {
    "января": 1, "февраля": 2, "марта": 3, "апреля": 4,
    "мая": 5, "июня": 6, "июля": 7, "августа": 8,
    "сентября": 9, "октября": 10, "ноября": 11, "декабря": 12,
}
ROOM_RE = re.compile(r"(?:ауд\.?|а\.|каб\.?)\s*([А-ЯA-Z]?\s*\d{1,4})", re.I)
PAIR_RE = re.compile(r"^\s*([1-7])\s*[.)]\s*(.*?)\s*$")
GROUP_HEADER_RE = re.compile(r"^\s*269\s*(?:\((.*?)\))?\s*$", re.I)
OTHER_HEADER_RE = re.compile(
    r"^\s*(?:\d{3,4}|[А-ЯЁA-Z]{1,6}[-–]?\d{1,4})\s*(?:\([^)]*\))?\s*$"
)

SESSION = requests.Session()
SESSION.headers.update({"User-Agent": "Schedule269Bot/1.0 (+https://github.com/dimonstrro-269/schedule-269)"})


def log(message: str) -> None:
    print(message, flush=True)


def parse_date(text: str, url: str) -> date | None:
    normalized = (text or "").lower().replace("ё", "е")
    match = re.search(r"(\d{1,2})\s+([а-я]+)\s+(\d{4})", normalized)
    if match and match.group(2) in MONTHS:
        return date(int(match.group(3)), MONTHS[match.group(2)], int(match.group(1)))
    match = re.search(r"(?<!\d)(\d{1,2})[._-](\d{1,2})(?:[._-](\d{2,4}))?(?!\d)", url)
    if match:
        year = int(match.group(3)) if match.group(3) else datetime.now(TIME_ZONE).year
        if year < 100:
            year += 2000
        try:
            return date(year, int(match.group(2)), int(match.group(1)))
        except ValueError:
            return None
    return None


def schedule_links() -> list[tuple[date, str]]:
    response = SESSION.get(SOURCE_PAGE, timeout=40)
    response.raise_for_status()
    soup = BeautifulSoup(response.text, "html.parser")
    found: dict[tuple[date, str], None] = {}
    for anchor in soup.find_all("a", href=True):
        href = urljoin(SOURCE_PAGE, anchor["href"].strip())
        if not href.lower().split("?", 1)[0].endswith(".pdf"):
            continue
        label = " ".join(anchor.get_text(" ", strip=True).split())
        date_value = parse_date(label, href)
        if date_value:
            found[(date_value, href)] = None
    return sorted(found.keys(), key=lambda item: (item[0], item[1]))


def line_records(page: fitz.Page) -> list[dict]:
    records = []
    data = page.get_text("dict", sort=True)
    for block in data.get("blocks", []):
        for line in block.get("lines", []):
            spans = line.get("spans", [])
            text = "".join(span.get("text", "") for span in spans).strip()
            if not text:
                continue
            boxes = [span["bbox"] for span in spans if span.get("text", "").strip()]
            if not boxes:
                continue
            x0 = min(box[0] for box in boxes)
            y0 = min(box[1] for box in boxes)
            x1 = max(box[2] for box in boxes)
            y1 = max(box[3] for box in boxes)
            records.append({
                "text": re.sub(r"\s+", " ", text),
                "x0": x0, "x1": x1, "cx": (x0 + x1) / 2,
                "y0": y0, "y1": y1,
            })
    return sorted(records, key=lambda row: (round(row["y0"], 1), row["x0"]))


def normalize_room(value: str) -> str:
    value = value.strip()
    match = ROOM_RE.search(value)
    if not match:
        return value.upper()
    prefix = value[match.start():match.start(1)].lower()
    number = match.group(1).replace(" ", "").upper()
    if prefix.startswith(("а.", "ауд")):
        return "А" + number
    if prefix.startswith("каб"):
        return "Каб." + number
    return number


def room_from_header(value: str | None) -> str | None:
    if not value:
        return None
    match = ROOM_RE.search(value)
    if not match:
        return None
    # Keep any explicitly printed building/block information, too.
    return ROOM_RE.sub(lambda item: normalize_room(item.group(0)), value).strip(" ,;")


def parse_teacher_and_subject(value: str) -> tuple[str, str | None]:
    value = value.strip(" \t.;,")
    if not value:
        return "", None

    # In these PDFs a teacher surname is sometimes attached to an МДК code.
    attached = re.match(r"^(.*?\b\d{2}\.\d{2}(?:\.\d{2})?)\.([А-ЯЁ][а-яё-]+)$", value)
    if attached and attached.group(1).strip():
        return attached.group(1).strip(), attached.group(2).strip()

    # Or it is printed as the final, separately spaced surname (e.g. "БЖД Авасов").
    spaced = re.match(r"^(.*\S)\s+([А-ЯЁ][а-яё-]+)$", value)
    if spaced and spaced.group(1).strip() and not spaced.group(1).strip().endswith(("и", "в")):
        return spaced.group(1).strip(), spaced.group(2).strip()

    return value, None


def parse_pdf(pdf_bytes: bytes) -> list[dict]:
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    parsed: list[dict] = []

    for page in doc:
        rows = line_records(page)
        targets = [row for row in rows if GROUP_HEADER_RE.match(row["text"])]
        if not targets:
            continue

        headers = [row for row in rows if OTHER_HEADER_RE.match(row["text"])]
        for target in targets:
            same_header_row = [
                row for row in headers
                if abs(row["y0"] - target["y0"]) <= 9
            ]
            centers = sorted({row["cx"] for row in same_header_row})
            left = page.rect.x0
            right = page.rect.x1
            for center in centers:
                if center < target["cx"]:
                    left = max(left, (center + target["cx"]) / 2)
                elif center > target["cx"]:
                    right = min(right, (center + target["cx"]) / 2)

            # The next group heading in this same column starts a new block.
            later_headers = [
                row["y0"] for row in headers
                if row["y0"] > target["y1"] + 2
                and left <= row["cx"] <= right
            ]
            stop_y = min(later_headers) if later_headers else page.rect.y1 + 1

            header_match = GROUP_HEADER_RE.match(target["text"])
            default_room = room_from_header(header_match.group(1) if header_match else None)
            column_lines = [
                row for row in rows
                if row["y0"] > target["y1"] + 1
                and row["y0"] < stop_y - 1
                and left <= row["cx"] <= right
            ]

            for row in column_lines:
                pair_match = PAIR_RE.match(row["text"])
                if not pair_match:
                    continue
                number = int(pair_match.group(1))
                raw_value = pair_match.group(2).strip()
                if not raw_value:
                    continue

                override_match = ROOM_RE.search(raw_value)
                room = normalize_room(override_match.group(0)) if override_match else default_room
                if override_match:
                    raw_value = ROOM_RE.sub("", raw_value).strip(" \t,;.-")
                subject, teacher = parse_teacher_and_subject(raw_value)
                if not subject or subject in {"—", "-"}:
                    continue

                parsed.append({
                    "lesson_number": number,
                    "subject": subject,
                    "teacher": teacher,
                    "room": room,
                })

    # One row per pair. If PDF text extraction yields a duplicate, keep the first
    # occurrence from the target group column only.
    unique: dict[int, dict] = {}
    for lesson in parsed:
        unique.setdefault(lesson["lesson_number"], lesson)
    return [unique[key] for key in sorted(unique)]


def upsert_lessons(lesson_date: date, pdf_url: str, lessons: list[dict]) -> int:
    base_url = os.environ["SUPABASE_URL"].rstrip("/")
    service_key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    headers = {
        "apikey": service_key,
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=representation",
    }
    # New Supabase secret keys (sb_secret_...) are opaque API keys, not JWTs.
    # They must be sent only via apikey; putting one in Authorization causes
    # authentication failures. Legacy service_role keys are JWTs and still
    # require the Bearer header.
    if not service_key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {service_key}"
    group_response = SESSION.get(
        f"{base_url}/rest/v1/groups",
        params={"name": "eq.269", "select": "id", "limit": "1"},
        headers=headers,
        timeout=30,
    )
    group_response.raise_for_status()
    groups = group_response.json()
    if not groups:
        raise RuntimeError("В Supabase не найдена группа 269")
    group_id = groups[0]["id"]

    imported_at = datetime.now(TIME_ZONE).isoformat()
    payload = [{
        "group_id": group_id,
        "lesson_date": lesson_date.isoformat(),
        "lesson_number": item["lesson_number"],
        "subject": item["subject"],
        "teacher": item["teacher"],
        "room": item["room"],
        "source_pdf_url": pdf_url,
        "imported_at": imported_at,
    } for item in lessons]

    # start_time and end_time are intentionally omitted: existing bell times
    # must survive an upsert of the subject/teacher/room data.
    response = SESSION.post(
        f"{base_url}/rest/v1/lessons",
        params={"on_conflict": "group_id,lesson_date,lesson_number"},
        headers=headers,
        json=payload,
        timeout=45,
    )
    response.raise_for_status()
    return len(response.json())


def main() -> int:
    if not os.getenv("SUPABASE_URL") or not os.getenv("SUPABASE_SERVICE_ROLE_KEY"):
        log("ERROR: add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in GitHub Actions secrets.")
        return 2

    links = schedule_links()
    log(f"Official page: {SOURCE_PAGE}")
    log(f"PDF links found: {len(links)}")
    if not links:
        log("No dated PDF links found; nothing to import.")
        return 0

    imported_total = 0
    had_errors = False
    for lesson_date, pdf_url in links:
        try:
            response = SESSION.get(pdf_url, timeout=60)
            response.raise_for_status()
            if not response.content.startswith(b"%PDF"):
                log(f"SKIP {lesson_date}: response is not a PDF ({pdf_url})")
                had_errors = True
                continue
            lessons = parse_pdf(response.content)
            if not lessons:
                log(f"SKIP {lesson_date}: group 269 or its lesson rows were not confidently detected ({pdf_url})")
                had_errors = True
                continue
            count = upsert_lessons(lesson_date, pdf_url, lessons)
            imported_total += count
            log(f"OK {lesson_date}: upserted {count} lesson(s) for group 269 from {pdf_url}")
        except Exception as exc:
            log(f"ERROR {lesson_date} {pdf_url}: {type(exc).__name__}: {exc}")
            # Keep processing other dates, but let the final run show partial failure.
            had_errors = True

    log(f"Finished. Upserted rows reported by API: {imported_total}")
    return 1 if had_errors else 0


if __name__ == "__main__":
    sys.exit(main())
