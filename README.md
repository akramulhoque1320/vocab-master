# Vocab Master — IELTS

A Python (Flask + SQLite) site for learning IELTS vocabulary in a fixed order, from easy to hard.

- **20,000 words** in total. The **first 15,000 are a 2-month course** (the target can be changed in ⚙ Settings).
- Levels: **A1 → A2 → B1 → B2 → C1 → C2 (Pro)**, plus 5,000 **Bonus** words.
- Each set has 20 words:
  1. **Learn**: Bangla meaning, 🔊 pronunciation, definition, example, synonyms.
  2. **Test 1**: you see English and type Bangla, or see Bangla and type English. You need 80% to pass, and the next set opens only after you pass.
  3. **Test 2**: synonym MCQ on the words you got right.
  4. **Review**: words come back after 1 → 3 → 7 → 14 → 30 → 60 days.
- **Weekly Exam**: on day 7, up to 100 questions drawn from the words you learned that week.
- Dashboard: daily target, how far behind you are, streak, XP, and progress per level.

## Running it

```
run.bat
```

or

```
.venv\Scripts\python app.py
```

Then open http://localhost:5000 in your browser.

## Data

- `build_data.py` builds `data/words.json` from these sources:
  - frequency ranking: [wordfreq](https://github.com/rspeer/wordfreq)
  - definitions, examples and synonyms: WordNet (NLTK)
  - hand-written Bangla for the beginner words: `data/bn_*.txt`
  - your own PDF: `data/cambridge_raw.jsonl`
- If a word has no Bangla meaning, it is translated automatically the first time you open it. You can correct it on the word's page.
- `tools/ocr_pdf.py` reads the table pages of your own PDF with EasyOCR. The output is personal and stays out of git (see `.gitignore`).

## First-time setup

```
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python build_data.py
```
