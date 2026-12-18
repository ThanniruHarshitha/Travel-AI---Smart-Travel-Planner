import os
import re
import json
import pymupdf as fitz

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
DOCS_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
PDF_PATH = os.path.join(DOCS_DIR, "TravelAI_Complete_Knowledge_Base.pdf")
MD_PATH = os.path.join(DOCS_DIR, "TravelAI_Complete_Knowledge_Base.md")
OUT_DIR = os.path.join(os.environ.get("TEMP", "/tmp"), "travelai_pdf_qa")
os.makedirs(OUT_DIR, exist_ok=True)

with open(MD_PATH, "r", encoding="utf-8") as f:
    md_text = f.read()

md_headings = []
for line in md_text.splitlines():
    m = re.match(r"^(#{2,3})\s+(.+)$", line.strip())
    if m:
        level = 1 if len(m.group(1)) == 2 else 2
        title = re.sub(r"`([^`]+)`", r"\1", m.group(2)).strip()
        md_headings.append((level, title))

doc = fitz.open(PDF_PATH)
page_count = len(doc)
page_texts = [doc[i].get_text("text") for i in range(page_count)]
toc_entries = []
search_start_page = 2

for level, title in md_headings:
    key = re.sub(r"\s+", " ", title).strip()
    short_key = key[:45]
    found_page = None
    for pno in range(search_start_page, page_count):
        norm_page = re.sub(r"\s+", " ", page_texts[pno])
        if short_key in norm_page:
            found_page = pno + 1
            search_start_page = pno
            break
    if found_page is None:
        found_page = min(search_start_page + 1, page_count)
    toc_entries.append([level, title, found_page])

if toc_entries:
    if toc_entries[0][0] != 1:
        toc_entries[0][0] = 1
    doc.set_toc(toc_entries)
    tmp_pdf = PDF_PATH + ".tmp"
    doc.save(tmp_pdf, garbage=4, deflate=True)
    doc.close()
    os.replace(tmp_pdf, PDF_PATH)
    doc = fitz.open(PDF_PATH)

raw_dollar_leaks = []
raw_latex_leaks = []
rupee_count = 0
total_pdf_words = 0
for i, page in enumerate(doc):
    text = page.get_text("text")
    total_pdf_words += len(text.split())
    rupee_count += text.count("₹")
    if "$$" in text:
        raw_dollar_leaks.append(i + 1)
    if re.search(r"\\(frac|arcsin|sqrt|text|times|le|ge|to)\b", text):
        raw_latex_leaks.append(i + 1)

cols, rows = 3, 3
per_sheet = cols * rows
cell_w, cell_h, margin = 420, 594, 16
sheet_files = []
for start in range(0, len(doc), per_sheet):
    sheet_idx = (start // per_sheet) + 1
    sheet = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, cols * cell_w + (cols + 1) * margin, rows * cell_h + (rows + 1) * margin), False)
    sheet.set_rect(sheet.irect, (241, 245, 249))
    for offset in range(per_sheet):
        pno = start + offset
        if pno >= len(doc):
            break
        page = doc[pno]
        scale = min(cell_w / page.rect.width, cell_h / page.rect.height)
        pix = page.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
        r, c = offset // cols, offset % cols
        pix.set_origin(margin + c * (cell_w + margin), margin + r * (cell_h + margin))
        sheet.copy(pix, pix.irect)
    out_png = os.path.join(OUT_DIR, f"sheet_{sheet_idx:02d}.png")
    sheet.save(out_png)
    sheet_files.append(out_png)

print(json.dumps({
    "pdf_path": PDF_PATH,
    "pdf_bytes": os.path.getsize(PDF_PATH),
    "page_count": len(doc),
    "toc_bookmarks_count": len(doc.get_toc()),
    "md_words": len(md_text.split()),
    "md_lines": len(md_text.splitlines()),
    "pdf_words": total_pdf_words,
    "rupee_glyph_count": rupee_count,
    "raw_dollar_leaks_pages": raw_dollar_leaks,
    "raw_latex_leaks_pages": raw_latex_leaks,
    "contact_sheets": sheet_files,
}, indent=2))
