"""Export the public word data for the GitHub Pages site (docs/).

Uses ONLY open sources (wordfreq, WordNet, hand-written Bangla in data/bn_*.txt).
Data OCR'd from the personal PDF is deliberately left out: it must never be published.

Writes:
  docs/data/index.json      [[word, bn], ...] in serial order (search + quick lookups)
  docs/data/cNN.json        chunks of 500 words: [word, pos, bn, def, example, [syn]]
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import build_data  # noqa: E402

CHUNK = 500


def main():
    out_dir = os.path.join(HERE, "docs", "data")
    os.makedirs(out_dir, exist_ok=True)
    tmp = os.path.join(out_dir, "_all.json")
    words = build_data.main(out_path=tmp, use_cambridge=False)
    os.remove(tmp)
    assert not any(w.get("source") for w in words), "public export must not contain PDF data"
    for fn in os.listdir(out_dir):
        if fn.startswith("c") and fn.endswith(".json"):
            os.remove(os.path.join(out_dir, fn))
    index = [[w["word"], w["bn"]] for w in words]
    json.dump(index, open(os.path.join(out_dir, "index.json"), "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))
    for k in range(0, len(words), CHUNK):
        rows = [[w["word"], w["pos"], w["bn"], w["def"], w["example"], w["syn"]] for w in words[k:k + CHUNK]]
        json.dump(rows, open(os.path.join(out_dir, f"c{k // CHUNK:02d}.json"), "w", encoding="utf-8"),
                  ensure_ascii=False, separators=(",", ":"))
    print("exported", len(words), "words in", -(-len(words) // CHUNK), "chunks")


if __name__ == "__main__":
    main()
