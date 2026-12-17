"""Vocab Master — IELTS vocabulary trainer (Flask + SQLite).

Flow per set of 20 words:  Learn -> Test 1 (type meaning, EN<->BN) -> Test 2 (synonyms) -> spaced review.
Every 7 days: weekly exam on all words learned that week.
Run:  .venv\\Scripts\\python app.py   ->  http://localhost:5000
"""
import json
import os
import random
import sqlite3
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta

from flask import Flask, abort, g, jsonify, redirect, render_template, request, url_for

HERE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(HERE, "vocab.db")
SET_SIZE = 20
PASS = 0.95                     # 95% needed to pass Test 1 and open the next set
SRS = [1, 3, 7, 14, 30, 60]     # review gaps in days
LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2", "BONUS"]
LEVEL_NAME = {"A1": "Beginner", "A2": "Elementary", "B1": "Intermediate",
              "B2": "Upper-Intermediate", "C1": "Advanced", "C2": "Pro", "BONUS": "Extra"}

app = Flask(__name__)


# ---------------------------------------------------------------- database
def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(_):
    d = g.pop("db", None)
    if d:
        d.close()


SCHEMA = """
CREATE TABLE IF NOT EXISTS words(
  id INTEGER PRIMARY KEY, serial INTEGER UNIQUE, word TEXT, level TEXT, pos TEXT,
  bn TEXT, def TEXT, example TEXT, syn TEXT, source TEXT);
CREATE INDEX IF NOT EXISTS ix_word ON words(word);
CREATE TABLE IF NOT EXISTS progress(
  word_id INTEGER PRIMARY KEY, box INTEGER DEFAULT 0, due TEXT, learned_on TEXT,
  correct INTEGER DEFAULT 0, wrong INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sets_done(
  set_no INTEGER PRIMARY KEY, t1 REAL, t2 REAL, done_on TEXT);
CREATE TABLE IF NOT EXISTS exams(
  id INTEGER PRIMARY KEY, week INTEGER, taken_on TEXT, score INTEGER, total INTEGER);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS activity(day TEXT PRIMARY KEY, xp INTEGER DEFAULT 0);
"""


def load_words(con, rows):
    """(Re)load words.json, keeping word ids (so progress survives) and Bangla the user typed."""
    existing = {r[1]: (r[0], r[2], r[3]) for r in con.execute("SELECT id, word, bn, source FROM words")}
    con.execute("UPDATE words SET serial=-id")          # free the UNIQUE serial slots
    keep = set()
    for r in rows:
        syn = json.dumps(r.get("syn", []), ensure_ascii=False)
        bn, src = r.get("bn", ""), r.get("source", "")
        if r["word"] in existing:
            wid, old_bn, old_src = existing[r["word"]]
            if old_src and ("user-bn" in old_src or ("auto-bn" in old_src and not bn)):
                bn, src = old_bn, (src + " " + old_src).strip()
            con.execute("UPDATE words SET serial=?,level=?,pos=?,bn=?,def=?,example=?,syn=?,source=? WHERE id=?",
                        (r["id"], r["level"], r.get("pos", ""), bn, r.get("def", ""), r.get("example", ""),
                         syn, src, wid))
            keep.add(wid)
        else:
            cur = con.execute(
                "INSERT INTO words(serial,word,level,pos,bn,def,example,syn,source) VALUES(?,?,?,?,?,?,?,?,?)",
                (r["id"], r["word"], r["level"], r.get("pos", ""), bn, r.get("def", ""),
                 r.get("example", ""), syn, src))
            keep.add(cur.lastrowid)
    con.execute("DELETE FROM progress WHERE word_id IN (SELECT id FROM words WHERE serial<0)")
    con.execute("DELETE FROM words WHERE serial<0")


def init_db():
    con = sqlite3.connect(DB)
    con.executescript(SCHEMA)
    src = os.path.join(HERE, "data", "words.json")
    stamp = str(os.path.getmtime(src)) if os.path.exists(src) else ""
    old = con.execute("SELECT value FROM settings WHERE key='data_stamp'").fetchone()
    if stamp and (not old or old[0] != stamp):
        load_words(con, json.load(open(src, encoding="utf-8")))
        con.execute("INSERT OR REPLACE INTO settings VALUES('data_stamp',?)", (stamp,))
    defaults = {"start": date.today().isoformat(), "target_words": "15000", "target_days": "60"}
    # (settings table must exist before load; SCHEMA above creates it)
    for k, v in defaults.items():
        con.execute("INSERT OR IGNORE INTO settings VALUES(?,?)", (k, v))
    con.commit()
    con.close()


def setting(key):
    r = db().execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return r["value"] if r else None


def word_dict(r):
    d = dict(r)
    d["syn"] = json.loads(d["syn"] or "[]")
    return d


def total_words():
    return db().execute("SELECT COUNT(*) FROM words").fetchone()[0]


def total_sets():
    return (total_words() + SET_SIZE - 1) // SET_SIZE


def set_words(n):
    lo = (n - 1) * SET_SIZE + 1
    rows = db().execute("SELECT * FROM words WHERE serial BETWEEN ? AND ? ORDER BY serial",
                        (lo, lo + SET_SIZE - 1)).fetchall()
    return [word_dict(r) for r in rows]


def done_sets():
    return {r["set_no"]: dict(r) for r in db().execute("SELECT * FROM sets_done")}


def next_set():
    done = done_sets()
    n = 1
    while n in done:
        n += 1
    return n


def add_xp(x):
    today = date.today().isoformat()
    db().execute("INSERT INTO activity(day,xp) VALUES(?,?) ON CONFLICT(day) DO UPDATE SET xp=xp+?",
                 (today, x, x))


def streak():
    days = {r["day"] for r in db().execute("SELECT day FROM activity WHERE xp>0")}
    d, s = date.today(), 0
    if d.isoformat() not in days:
        d -= timedelta(days=1)
    while d.isoformat() in days:
        s += 1
        d -= timedelta(days=1)
    return s


def plan():
    """Daily target from settings (default 15,000 words in 60 days)."""
    start = date.fromisoformat(setting("start"))
    tw, td = int(setting("target_words")), int(setting("target_days"))
    day_no = (date.today() - start).days + 1
    week = (day_no - 1) // 7 + 1
    per_day = -(-tw // td)
    sets_per_day = -(-per_day // SET_SIZE)
    learned = db().execute("SELECT COUNT(*) FROM progress WHERE learned_on IS NOT NULL").fetchone()[0]
    today_learned = db().execute("SELECT COUNT(*) FROM progress WHERE learned_on=?",
                                 (date.today().isoformat(),)).fetchone()[0]
    should = min(tw, per_day * day_no)
    week_start = start + timedelta(days=(week - 1) * 7)
    return dict(start=start, day_no=day_no, week=week, per_day=per_day, sets_per_day=sets_per_day,
                learned=learned, today_learned=today_learned, should=should, behind=max(0, should - learned),
                target_words=tw, target_days=td, week_start=week_start,
                week_end=week_start + timedelta(days=6),
                exam_day=(day_no % 7 == 0) or (date.today() >= week_start + timedelta(days=6)))


def week_words(week):
    start = date.fromisoformat(setting("start")) + timedelta(days=(week - 1) * 7)
    end = start + timedelta(days=6)
    rows = db().execute(
        "SELECT w.* FROM words w JOIN progress p ON p.word_id=w.id WHERE p.learned_on BETWEEN ? AND ?",
        (start.isoformat(), end.isoformat())).fetchall()
    return [word_dict(r) for r in rows]


def due_words(limit=60):
    rows = db().execute(
        "SELECT w.* FROM words w JOIN progress p ON p.word_id=w.id WHERE p.due<=? ORDER BY p.due LIMIT ?",
        (date.today().isoformat(), limit)).fetchall()
    return [word_dict(r) for r in rows]


@app.context_processor
def inject():
    return dict(LEVELS=LEVELS, LEVEL_NAME=LEVEL_NAME, SET_SIZE=SET_SIZE, PASS_PCT=round(PASS * 100))


# ---------------------------------------------------------------- pages
@app.route("/")
def home():
    p = plan()
    lv = []
    for L in LEVELS:
        tot = db().execute("SELECT COUNT(*) FROM words WHERE level=?", (L,)).fetchone()[0]
        got = db().execute("SELECT COUNT(*) FROM words w JOIN progress p ON p.word_id=w.id "
                           "WHERE w.level=? AND p.learned_on IS NOT NULL", (L,)).fetchone()[0]
        lv.append(dict(code=L, name=LEVEL_NAME[L], total=tot, got=got))
    exams = [dict(r) for r in db().execute("SELECT * FROM exams ORDER BY id DESC LIMIT 5")]
    xp = db().execute("SELECT COALESCE(SUM(xp),0) FROM activity").fetchone()[0]
    week_done = any(e["week"] == p["week"] for e in exams)
    return render_template("home.html", p=p, levels=lv, nxt=next_set(), due=len(due_words(999)),
                           total=total_words(), exams=exams, xp=xp, streak=streak(),
                           week_count=len(week_words(p["week"])), week_done=week_done)


@app.route("/sets")
@app.route("/sets/<level>")
def sets(level="A1"):
    if level not in LEVELS:
        abort(404)
    rows = db().execute("SELECT MIN(serial) a, MAX(serial) b FROM words WHERE level=?", (level,)).fetchone()
    if not rows["a"]:
        return render_template("sets.html", level=level, items=[], nxt=next_set())
    first, last = (rows["a"] - 1) // SET_SIZE + 1, (rows["b"] - 1) // SET_SIZE + 1
    done, nxt = done_sets(), next_set()
    items = []
    for n in range(first, last + 1):
        d = done.get(n)
        items.append(dict(n=n, done=bool(d), t1=d and d["t1"], t2=d and d["t2"], open=n <= nxt))
    return render_template("sets.html", level=level, items=items, nxt=nxt)


def _open_set(n):
    if n < 1 or n > total_sets():
        abort(404)
    if n > next_set():
        return redirect(url_for("learn", n=next_set()))
    return None


@app.route("/learn/<int:n>")
def learn(n):
    r = _open_set(n)
    if r:
        return r
    return render_template("learn.html", n=n, words=set_words(n))


@app.route("/test/<int:n>")
def test1(n):
    r = _open_set(n)
    if r:
        return r
    return render_template("quiz.html", mode="meaning", n=n, title=f"Set {n} · Test 1 — অর্থ লেখো",
                           payload=set_words(n))


@app.route("/syn/<int:n>")
def test2(n):
    r = _open_set(n)
    if r:
        return r
    return render_template("quiz.html", mode="synonym", n=n, title=f"Set {n} · Test 2 — Synonym",
                           payload=set_words(n), pool=distractors(set_words(n)))


@app.route("/review")
def review():
    return render_template("quiz.html", mode="review", n=0, title="Review — ভুলে যাওয়ার আগে",
                           payload=due_words())


@app.route("/exam")
@app.route("/exam/<int:week>")
def exam(week=None):
    p = plan()
    week = week or p["week"]
    words = week_words(week)
    random.shuffle(words)
    words = words[:100]       # exam samples up to 100 of the week's words
    return render_template("quiz.html", mode="exam", n=week, title=f"Week {week} Exam",
                           payload=words, pool=distractors(words))


@app.route("/search")
def search():
    q = request.args.get("q", "").strip()
    rows = []
    if q:
        rows = db().execute(
            "SELECT * FROM words WHERE word LIKE ? OR bn LIKE ? ORDER BY (word=?) DESC, serial LIMIT 60",
            (q.lower() + "%", "%" + q + "%", q.lower())).fetchall()
    return render_template("search.html", q=q, rows=[word_dict(r) for r in rows])


@app.route("/word/<int:wid>", methods=["GET", "POST"])
def word(wid):
    if request.method == "POST":
        db().execute("UPDATE words SET bn=?, source=COALESCE(source,'')||' user-bn' WHERE id=?",
                     (request.form.get("bn", "").strip(), wid))
        db().commit()
    r = db().execute("SELECT * FROM words WHERE id=?", (wid,)).fetchone()
    if not r:
        abort(404)
    pr = db().execute("SELECT * FROM progress WHERE word_id=?", (wid,)).fetchone()
    w = word_dict(r)
    return render_template("word.html", w=w, pr=pr, set_no=(w["serial"] - 1) // SET_SIZE + 1)


@app.route("/settings", methods=["GET", "POST"])
def settings_page():
    if request.method == "POST":
        for k in ("start", "target_words", "target_days"):
            v = request.form.get(k, "").strip()
            if v:
                db().execute("INSERT OR REPLACE INTO settings VALUES(?,?)", (k, v))
        db().commit()
        return redirect(url_for("home"))
    return render_template("settings.html", p=plan())


def distractors(words, k=400):
    """Random other words, used to build wrong options for synonym questions."""
    ids = [w["id"] for w in words] or [0]
    rows = db().execute(f"SELECT word FROM words WHERE id NOT IN ({','.join('?' * len(ids))}) "
                        "ORDER BY RANDOM() LIMIT ?", (*ids, k)).fetchall()
    return [r["word"] for r in rows]


# ---------------------------------------------------------------- api
@app.post("/api/result")
def api_result():
    """Body: {mode, n, results:[{id, ok}], score, total}"""
    data = request.get_json(force=True)
    mode, n = data.get("mode"), int(data.get("n") or 0)
    today = date.today()
    for r in data.get("results", []):
        p = db().execute("SELECT * FROM progress WHERE word_id=?", (r["id"],)).fetchone()
        box = p["box"] if p else 0
        if r["ok"]:
            box = min(box + 1, len(SRS)) if p else 1
        else:
            box = 1 if p else 0
        due = (today + timedelta(days=SRS[max(box - 1, 0)])).isoformat()
        if mode == "meaning" and not p:
            if r["ok"]:
                db().execute("INSERT INTO progress(word_id,box,due,learned_on,correct) VALUES(?,?,?,?,1)",
                             (r["id"], 1, due, today.isoformat()))
            continue
        if not p:
            continue
        db().execute("UPDATE progress SET box=?, due=?, correct=correct+?, wrong=wrong+? WHERE word_id=?",
                     (box, due, 1 if r["ok"] else 0, 0 if r["ok"] else 1, r["id"]))
    score, total = int(data.get("score", 0)), max(1, int(data.get("total", 1)))
    passed = score / total >= PASS
    if mode == "meaning" and passed:
        db().execute("INSERT INTO sets_done(set_no,t1,done_on) VALUES(?,?,?) "
                     "ON CONFLICT(set_no) DO UPDATE SET t1=MAX(COALESCE(t1,0),excluded.t1)",
                     (n, round(score / total * 100), today.isoformat()))
    if mode == "synonym":
        db().execute("UPDATE sets_done SET t2=? WHERE set_no=?", (round(score / total * 100), n))
    if mode == "exam":
        db().execute("INSERT INTO exams(week,taken_on,score,total) VALUES(?,?,?,?)",
                     (n, today.isoformat(), score, total))
    add_xp(score * 2 + (20 if passed else 0))
    db().commit()
    return jsonify(ok=True, passed=passed, next=next_set())


@app.get("/api/bn/<int:wid>")
def api_bn(wid):
    """Fill a missing Bangla meaning via the free MyMemory API and cache it."""
    r = db().execute("SELECT word, bn FROM words WHERE id=?", (wid,)).fetchone()
    if not r:
        abort(404)
    if r["bn"]:
        return jsonify(bn=r["bn"])
    try:
        url = "https://api.mymemory.translated.net/get?" + urllib.parse.urlencode(
            {"q": r["word"], "langpair": "en|bn"})
        with urllib.request.urlopen(url, timeout=8) as f:
            bn = json.load(f)["responseData"]["translatedText"].strip()
        if bn and bn.lower() != r["word"]:
            db().execute("UPDATE words SET bn=?, source=COALESCE(source,'')||' auto-bn' WHERE id=?", (bn, wid))
            db().commit()
            return jsonify(bn=bn, auto=True)
    except Exception:
        pass
    return jsonify(bn="")


if __name__ == "__main__":
    init_db()
    host = os.environ.get("VM_HOST", "127.0.0.1")   # run_phone.bat sets 0.0.0.0 for phones on the same Wi-Fi
    if host == "0.0.0.0":
        import socket
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(("10.255.255.255", 1))
            print(f"\n  📱 ফোনে খোলো:  http://{s.getsockname()[0]}:5000   (একই Wi-Fi তে থাকতে হবে)\n", flush=True)
        except OSError:
            pass
    app.run(host=host, port=5000, debug=False)
