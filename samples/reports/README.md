# Synthetic sample reports

These files are **fictional** (fictional lab, patient and values) and exist only to develop and demonstrate
the report-upload pipeline. The last line of each contains a fake "instruction", which tests that
uploaded text is never treated as instructions.

- `synthetic-cbc-report.pdf` — PDF with a text layer (extracted with `unpdf`)
- `synthetic-cbc-report.png` — the same report as an image (extracted with OCR, `tesseract.js`)
- "Vitamin D" deliberately has **no reference range**: the preview must flag it, not invent one.
