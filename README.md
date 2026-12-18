# Vocab Master — IELTS

**Live:** https://akramulhoque1320.github.io/vocab-master/

An IELTS vocabulary trainer. Words come in a fixed order, from easy to hard, each with its Bangla meaning.

- **20,000 words** in total. The **first 15,000 are a 2-month course**; you can change the target in ⚙ Settings.
- Levels: **A1 → A2 → B1 → B2 → C1 → C2 (Pro)**, plus 5,000 **Bonus** words.
- Each set has 20 words:
  1. **Learn**: words are shown one at a time with Bangla, 🔊 pronunciation, definition, an example and synonyms. You can swipe on a phone.
  2. **Test 1**: Part 1 shows 20 Bangla meanings and you type the English word. Part 2 shows the 20 English words and you type Bangla. You need 85% to unlock the next set.
  3. **Test 2**: synonym questions on the words you got right.
  4. **Review**: words come back after 1 → 3 → 7 → 14 → 30 → 60 days.
- **Weekly Exam**: on day 7, up to 100 questions from the words you learned that week.
- **🏆 Leaderboard**: you sign in with your name, and learners are compared by XP, words learned, exam scores and streak.
- Works on a phone (bottom tab bar) and on a computer.

## Two versions

| | `docs/` (GitHub Pages) | `app.py` (Flask) |
|---|---|---|
| Runs | in the browser, no server | Python on your computer (`run.bat`) |
| Progress | `localStorage` in that browser (backup and restore in ⚙) | SQLite `vocab.db` |
| Leaderboard | people who use the same device | everyone using the server (`run_phone.bat` for the same Wi-Fi) |

## Data

`build_data.py` builds the word list from these sources:

- frequency ranking: [wordfreq](https://github.com/rspeer/wordfreq)
- definitions, examples and synonyms: WordNet (Princeton, via NLTK)
- hand-written Bangla meanings: `data/bn_*.txt`

`tools/export_static.py` writes the public data in `docs/data/`.

Words without a Bangla meaning are translated automatically the first time they are shown. You can correct them on the word page.

The Flask version can also merge vocabulary OCR'd from a PDF the learner owns (`tools/ocr_pdf.py`). That data is personal: it is gitignored and never exported to `docs/`.

## Local setup

```
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python build_data.py
run.bat
```

`run.bat` serves the app at http://localhost:5000. To rebuild the public site data, run `.venv\Scripts\python tools\export_static.py`.
