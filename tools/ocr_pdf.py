"""OCR the user's own 'Cambridge Reading Vocabulary A-Z.pdf' table pages into data/cambridge_raw.jsonl.

Each table row: No | Word | Bangla | English meaning | Synonyms.
Finds table grid lines, crops each cell, and runs EasyOCR recognition per cell (fast, no detection).
Resumable: pages already in the output file are skipped.
Usage: python tools/ocr_pdf.py [first_page] [last_page]
"""
import json
import os
import sys
import time

import numpy as np
import pymupdf
import easyocr

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF = r"C:\Users\user\Downloads\Cambridge Reading Vocabulary A-Z.pdf"
OUT = os.path.join(HERE, "data", "cambridge_raw.jsonl")
DPI = 200


def lines_1d(mask, axis, min_frac):
    """Return centre positions of runs where dark-pixel fraction along axis > min_frac."""
    frac = mask.mean(axis=axis)
    idx = np.where(frac > min_frac)[0]
    out, start = [], None
    for k, i in enumerate(idx):
        if start is None:
            start = i
        if k == len(idx) - 1 or idx[k + 1] != i + 1:
            out.append((start + i) // 2)
            start = None
    return out


def merge_close(pos, gap=15):
    out = []
    for p in pos:
        if out and p - out[-1] < gap:
            out[-1] = (out[-1] + p) // 2
        else:
            out.append(p)
    return out


def grid(gray):
    """Find the table: horizontal row lines first, then the vertical column lines inside it."""
    dark = gray < 110
    h, w = dark.shape
    ys = merge_close(lines_1d(dark, 1, 0.45), 8)     # row lines span most of the page width
    if len(ys) < 3:
        return None, None
    top, bottom = ys[0], ys[-1]
    xs = merge_close(lines_1d(dark[top:bottom], 0, 0.8))  # column lines run the full table height
    if len(xs) != 6:      # expected: left border + 4 dividers + right border
        return None, ys
    return xs, ys


def split_lines(cell):
    """Split a cell image into text lines by horizontal ink projection."""
    ink = (cell < 110).sum(axis=1)
    rows = np.where(ink > 0)[0]
    out, start, prev = [], None, None
    for r in rows:
        if start is None:
            start = prev = r
        elif r - prev > 3:
            out.append((start, prev))
            start = r
        prev = r
    if start is not None:
        out.append((start, prev))
    return [cell[max(a - 3, 0):b + 4] for a, b in out if b - a >= 8]


def main():
    first = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    doc = pymupdf.open(PDF)
    last = int(sys.argv[2]) if len(sys.argv) > 2 else len(doc) - 1
    import glob
    done = set()
    for fn in glob.glob(os.path.join(HERE, "data", "cambridge_raw*.jsonl")):
        for line in open(fn, encoding="utf-8"):
            done.add(json.loads(line)["page"])
    out_path = OUT.replace(".jsonl", f"_{first:03d}.jsonl")
    en = easyocr.Reader(["en"], gpu=False, verbose=False)
    bn = easyocr.Reader(["bn", "en"], gpu=False, verbose=False)

    def rec(reader, img):
        if img.size == 0 or (img < 110).mean() < 0.003:
            return ""
        parts = []
        for ln in split_lines(img):
            parts += reader.recognize(ln, detail=0)
        return " ".join(p.strip() for p in parts if p.strip())

    def line_boxes(gray, a, b, x0, x1):
        """Text-line boxes [x_min, x_max, y_min, y_max] inside one cell (page coordinates)."""
        cell = gray[a:b, x0:x1]
        if cell.size == 0 or (cell < 110).mean() < 0.003:
            return []
        ink = (cell < 110).sum(axis=1)
        rows_ = np.where(ink > 0)[0]
        out, start, prev = [], None, None
        for r in rows_:
            if start is None:
                start = prev = r
            elif r - prev > 3:
                out.append((start, prev))
                start = r
            prev = r
        if start is not None:
            out.append((start, prev))
        boxes = []
        for s, e in out:
            if e - s < 8:
                continue
            cols = np.where((cell[s:e + 1] < 110).any(axis=0))[0]
            lo, hi = cols[0], cols[-1]
            boxes.append([x0 + max(lo - 5, 0), min(x0 + hi + 6, x1), a + max(s - 3, 0), a + e + 4])
        return boxes

    def batch_read(reader, gray, boxes):
        """Recognise many line boxes of one page in a single batched call; returns texts in order."""
        if not boxes:
            return []
        res = reader.recognize(gray, horizontal_list=boxes, free_list=[], detail=1, batch_size=32)
        by_pos = {}
        for box, text, _ in res:
            by_pos[(int(box[0][0]), int(box[0][1]))] = text
        return [by_pos.get((bx[0], bx[2]), "") for bx in boxes]

    with open(out_path, "a", encoding="utf-8") as f:
        for pno in range(first, last + 1):
            if pno in done:
                continue
            t = time.time()
            pix = doc[pno].get_pixmap(dpi=DPI, colorspace=pymupdf.csGRAY)
            gray = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.h, pix.w)
            xs, ys = grid(gray)
            rows = []
            if xs:
                # columns: 0 No (skipped) | 1 Word | 2 Bangla | 3 Meaning | 4 Synonyms
                cells = []   # per row: {col: [box indexes]}
                en_boxes, bn_boxes = [], []
                for a, b in zip(ys, ys[1:]):
                    if b - a < 25:
                        continue
                    row = {}
                    for c in (1, 2, 3, 4):
                        bx = line_boxes(gray, a + 4, b - 3, xs[c] + 4, xs[c + 1] - 4)
                        tgt = bn_boxes if c == 2 else en_boxes
                        row[c] = list(range(len(tgt), len(tgt) + len(bx)))
                        tgt.extend(bx)
                    cells.append(row)
                en_txt = batch_read(en, gray, en_boxes)
                bn_txt = batch_read(bn, gray, bn_boxes)
                for row in cells:
                    get = lambda c, src: " ".join(src[k].strip() for k in row[c] if src[k].strip())
                    word = get(1, en_txt)
                    if not word:
                        continue
                    rows.append({"word": word, "bn": get(2, bn_txt), "meaning": get(3, en_txt),
                                 "syn": get(4, en_txt)})
            f.write(json.dumps({"page": pno, "grid": bool(xs), "rows": rows}, ensure_ascii=False) + "\n")
            f.flush()
            print(f"page {pno}: {len(rows)} rows in {time.time() - t:.1f}s", flush=True)


if __name__ == "__main__":
    main()
