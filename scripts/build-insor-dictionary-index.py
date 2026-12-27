#!/usr/bin/env python3
"""Build a structured INSOR LSC dictionary index and progress tracker.

Extracts the alphabetical entry index from
docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf,
maps each entry to its thematic section and PDF page (printedPage + 52),
cross-references mobile/assets/data/lsc_linguistic_catalog.json and
mobile/assets/motions/drafts/**/*.authoring.json, and writes:
  - docs/references/lsc-manuals/insor-dictionary-index.json
  - docs/references/lsc-manuals/INSOR_PROGRESS.md
"""

from __future__ import annotations

import json
import re
import subprocess
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PDF_PATH = ROOT / "docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf"
CATALOG_PATH = ROOT / "mobile/assets/data/lsc_linguistic_catalog.json"
DRAFTS_DIR = ROOT / "mobile/assets/motions/drafts"
OUT_JSON = ROOT / "docs/references/lsc-manuals/insor-dictionary-index.json"
OUT_MD = ROOT / "docs/references/lsc-manuals/INSOR_PROGRESS.md"

PDF_PAGE_OFFSET = 52
INDEX_START_PDF_PAGE = 601
INDEX_END_PDF_PAGE = 615

SECTIONS: list[tuple[int, int, str]] = [
    (3, 16, "I. HOMBRE > Ser humano"),
    (17, 30, "I. HOMBRE > Cuerpo humano"),
    (31, 42, "I. HOMBRE > Fisiología"),
    (43, 56, "I. HOMBRE > Alimentación: Frutas y verduras"),
    (57, 78, "I. HOMBRE > Alimentación: Comidas, bebidas y afines"),
    (79, 94, "I. HOMBRE > Vestuario"),
    (95, 102, "I. HOMBRE > Aseo personal"),
    (103, 114, "I. HOMBRE > Salud"),
    (115, 124, "I. HOMBRE > Inteligencia"),
    (125, 130, "I. HOMBRE > Espacio"),
    (131, 134, "I. HOMBRE > Tiempo: Días de la semana"),
    (135, 140, "I. HOMBRE > Tiempo: Meses del año"),
    (141, 154, "I. HOMBRE > Tiempo: Expresiones de tiempo"),
    (155, 164, "I. HOMBRE > Cantidad: Números"),
    (165, 168, "I. HOMBRE > Cantidad: Expresiones de cantidad"),
    (169, 202, "I. HOMBRE > Características y sentimientos"),
    (203, 218, "II. SOCIEDAD > Familia y relaciones personales"),
    (219, 238, "II. SOCIEDAD > Actividades: Profesiones y oficios"),
    (239, 270, "II. SOCIEDAD > Actividades: Acciones y distracciones"),
    (271, 282, "II. SOCIEDAD > Deportes"),
    (283, 306, "II. SOCIEDAD > Entorno urbano: Ciudad"),
    (307, 318, "II. SOCIEDAD > Transporte"),
    (319, 326, "II. SOCIEDAD > Tecnología"),
    (327, 368, "II. SOCIEDAD > Hogar y vivienda"),
    (369, 394, "II. SOCIEDAD > Instituciones sociales: Administración, gobierno y comercio"),
    (395, 414, "II. SOCIEDAD > Educación: Entorno educativo"),
    (415, 424, "II. SOCIEDAD > Educación: Útiles escolares"),
    (425, 432, "II. SOCIEDAD > Religión"),
    (433, 442, "II. SOCIEDAD > Sanciones sociales y vicios"),
    (443, 462, "II. SOCIEDAD > Lenguaje y comunicación: Comunicación y afines"),
    (463, 472, "II. SOCIEDAD > Cultura sorda"),
    (473, 478, "II. SOCIEDAD > Calificar"),
    (479, 484, "II. SOCIEDAD > Interrogar"),
    (485, 492, "II. SOCIEDAD > Fórmulas de cortesía"),
    (493, 504, "III. ENTORNO NATURAL > Naturaleza"),
    (505, 522, "III. ENTORNO NATURAL > Animales"),
    (523, 530, "III. ENTORNO NATURAL > Geografía"),
    (531, 542, "III. ENTORNO NATURAL > Cualidades de objetos"),
    (543, 548, "III. ENTORNO NATURAL > Colores"),
    (549, 999, "Anexos"),
]


def normalize_key(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text)
    no_accents = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return re.sub(r"[^A-Z0-9]+", " ", no_accents.upper()).strip()


def section_for_page(printed_page: int) -> str:
    for start, end, name in SECTIONS:
        if start <= printed_page <= end:
            return name
    return "Sin sección"


def extract_insor_entries() -> list[dict]:
    raw = subprocess.check_output(
        [
            "pdftotext",
            "-f",
            str(INDEX_START_PDF_PAGE),
            "-l",
            str(INDEX_END_PDF_PAGE),
            str(PDF_PATH),
            "-",
        ],
        text=True,
        errors="replace",
    )

    ignored_exact = {
        "INDICE DE ENTRADAS",
        "ÍNDICE DE ENTRADAS",
        "Profesiones y oficios",
        "DICCIONARIO BÁSICO DE LA LENGUA DE SEÑAS COLOMBIANA",
        "ANEXO 3. PUNTOS DE REFERENCIA CORPORALES",
        "ANEXOS",
        "PARA LA REALIZACIÓN DE LA SEÑA",
    }

    lines = [line.strip() for line in raw.splitlines()]
    merged: list[str] = []
    pending_head: str | None = None

    for line in lines:
        if not line or line in ignored_exact or re.fullmatch(r"\d+", line):
            continue
        if line.startswith(","):
            if pending_head:
                merged.append(f"{pending_head}{line}")
                pending_head = None
            continue
        if pending_head:
            merged.append(pending_head)
            pending_head = None
        if re.match(r"^.+?,\s*\d+(?:\s*,\s*\d+)*$", line):
            merged.append(line)
        else:
            pending_head = line

    if pending_head:
        merged.append(pending_head)

    entries: list[dict] = []
    for item in merged:
        match = re.match(r"^(.+?)\s*,\s*(\d+(?:\s*,\s*\d+)*)$", item)
        if not match:
            continue
        headword = match.group(1).strip()
        pages = [int(p.strip()) for p in match.group(2).split(",")]
        primary_page = pages[0]
        entries.append(
            {
                "entry": headword,
                "printedPage": primary_page,
                "pdfPage": primary_page + PDF_PAGE_OFFSET,
                "allPrintedPages": pages,
                "section": section_for_page(primary_page),
            }
        )
    return entries


def load_vozual_status() -> tuple[dict[str, tuple[str, str]], dict[str, tuple[str, str]]]:
    """Return (catalog_by_key, drafts_by_key) mapping normalized key -> (gloss, status)."""
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    catalog_by_key: dict[str, tuple[str, str]] = {}

    for entry in catalog.get("entries", []):
        gloss = entry["gloss"]
        status = entry.get("review", {}).get("status", "unknown")
        keys = {normalize_key(gloss)}
        spanish = entry.get("spanish", {})
        for lemma in spanish.get("lemmas", []):
            keys.add(normalize_key(lemma))
        for syn in spanish.get("synonyms", []):
            keys.add(normalize_key(syn))
        for k in keys:
            if k and k not in catalog_by_key:
                catalog_by_key[k] = (gloss, status)

    drafts_by_key: dict[str, tuple[str, str]] = {}
    for path in sorted(DRAFTS_DIR.rglob("*.authoring.json")):
        if "noaprobado" in path.name:
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        gloss = data.get("gloss", "")
        if not gloss:
            continue
        rel = str(path.relative_to(ROOT))
        drafts_by_key[normalize_key(gloss)] = (gloss, rel)

    return catalog_by_key, drafts_by_key


def match_entry(
    headword: str,
    catalog_by_key: dict[str, tuple[str, str]],
    drafts_by_key: dict[str, tuple[str, str]],
) -> tuple[str, str | None, str | None]:
    parts = [p.strip() for p in headword.split("/") if p.strip()]
    candidates = [headword, *parts]
    for cand in candidates:
        key = normalize_key(cand)
        if key in catalog_by_key:
            gloss, status = catalog_by_key[key]
            return status, gloss, None
    for cand in candidates:
        key = normalize_key(cand)
        if key in drafts_by_key:
            gloss, rel_path = drafts_by_key[key]
            return "draft", gloss, rel_path
    return "not_started", None, None


def main() -> None:
    raw_entries = extract_insor_entries()
    catalog_by_key, drafts_by_key = load_vozual_status()

    enriched: list[dict] = []
    status_counts: dict[str, int] = {}
    section_stats: dict[str, dict[str, int]] = {}

    for item in raw_entries:
        status, gloss, draft_path = match_entry(
            item["entry"], catalog_by_key, drafts_by_key
        )
        record = {
            **item,
            "status": status,
            "catalogGloss": gloss,
        }
        if draft_path:
            record["draftPath"] = draft_path
        enriched.append(record)

        status_counts[status] = status_counts.get(status, 0) + 1
        sec = item["section"]
        if sec not in section_stats:
            section_stats[sec] = {"total": 0, "done": 0, "in_progress": 0, "not_started": 0}
        section_stats[sec]["total"] += 1
        if status in ("approved", "legacy_approved"):
            section_stats[sec]["done"] += 1
        elif status in ("draft", "pending", "blocked"):
            section_stats[sec]["in_progress"] += 1
        else:
            section_stats[sec]["not_started"] += 1

    payload = {
        "source": "Diccionario básico de la Lengua de Señas Colombiana (INSOR / Instituto Caro y Cuervo, 2006)",
        "pdfPath": "docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf",
        "pdfPageOffset": PDF_PAGE_OFFSET,
        "totalEntries": len(enriched),
        "statusCounts": status_counts,
        "entries": enriched,
    }
    OUT_JSON.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    # Build Markdown summary
    ordered_sections = [name for _, _, name in SECTIONS if name in section_stats]
    in_progress_items = [
        e for e in enriched if e["status"] in ("draft", "pending", "blocked")
    ]

    # Recommended continuations: sections that already have progress but aren't 100% done
    lines: list[str] = [
        "# INSOR LSC Dictionary Progress Tracker",
        "",
        f"Generated from `diccionario-basico-lsc-insor-mineducacion.pdf` (PDF page = printed page + {PDF_PAGE_OFFSET}) cross-referenced with `mobile/assets/data/lsc_linguistic_catalog.json` and `mobile/assets/motions/drafts/`.",
        "",
        "To refresh after authoring, approving, or publishing a sign:",
        "```bash",
        "python3 scripts/build-insor-dictionary-index.py",
        "```",
        "",
        "## Summary",
        "",
        f"- **Total INSOR entries:** {len(enriched)}",
        f"- **Approved (`approved`):** {status_counts.get('approved', 0)}",
        f"- **Legacy approved (`legacy_approved`):** {status_counts.get('legacy_approved', 0)}",
        f"- **Drafts (`draft`):** {status_counts.get('draft', 0)}",
        f"- **Pending / Blocked in catalog:** {status_counts.get('pending', 0) + status_counts.get('blocked', 0)}",
        f"- **Not started (`not_started`):** {status_counts.get('not_started', 0)}",
        "",
    ]

    if in_progress_items:
        lines.extend(["## Currently In Progress / Pending / Blocked", ""])
        for item in in_progress_items:
            extra = f" (`{item['draftPath']}`)" if item.get("draftPath") else ""
            lines.append(
                f"- **{item['entry']}** — `{item['status']}`{extra} | {item['section']} | INSOR p. {item['printedPage']} (PDF p. {item['pdfPage']})"
            )
        lines.append("")

    lines.extend(
        [
            "## Progress by INSOR Thematic Section",
            "",
            "| Thematic Section | Done | In Progress | Not Started | Total |",
            "| --- | ---: | ---: | ---: | ---: |",
        ]
    )
    for sec in ordered_sections:
        st = section_stats[sec]
        lines.append(
            f"| {sec} | {st['done']} | {st['in_progress']} | {st['not_started']} | {st['total']} |"
        )
    lines.append("")

    lines.extend(
        [
            "## Next Signs to Continue (Partially Completed Sections)",
            "",
            "Sections where Vozual already has approved signs, showing the next `not_started` INSOR entries in page order:",
            "",
        ]
    )
    for sec in ordered_sections:
        if sec == "Anexos":
            continue
        st = section_stats[sec]
        if st["done"] > 0 and st["not_started"] > 0:
            next_items = [
                e
                for e in enriched
                if e["section"] == sec and e["status"] == "not_started"
            ]
            next_items.sort(key=lambda x: (x["printedPage"], x["entry"]))
            preview = ", ".join(
                f"`{e['entry']}` (p.{e['printedPage']}/PDF {e['pdfPage']})"
                for e in next_items[:6]
            )
            more = f" (+{len(next_items) - 6} more)" if len(next_items) > 6 else ""
            lines.append(f"- **{sec}** ({st['done']}/{st['total']}): {preview}{more}")
    lines.append("")

    OUT_MD.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {OUT_JSON.relative_to(ROOT)} ({len(enriched)} entries)")
    print(f"Wrote {OUT_MD.relative_to(ROOT)}")
    print("Status counts:", status_counts)


if __name__ == "__main__":
    main()
