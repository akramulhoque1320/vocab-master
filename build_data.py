"""Build data/words.json: 20,000 IELTS-useful English words in serial (frequency) order.

Sources (free/open):
  - wordfreq (frequency ranking)
  - WordNet via NLTK (part of speech, definition, example, synonyms)
  - data/bn_core.json (hand-written Bangla meanings for the core words)
Run:  .venv\\Scripts\\python build_data.py
"""
import json
import os
import re

import nltk

HERE = os.path.dirname(os.path.abspath(__file__))
nltk.data.path.insert(0, os.path.join(HERE, "nltk_data"))
for pkg in ("wordnet", "omw-1.4", "stopwords"):
    try:
        nltk.data.find(f"corpora/{pkg}")
    except LookupError:
        nltk.download(pkg, download_dir=os.path.join(HERE, "nltk_data"), quiet=True)

from nltk.corpus import stopwords, wordnet as wn  # noqa: E402
from wordfreq import top_n_list, zipf_frequency  # noqa: E402

TOTAL = 20000
COURSE = 15000   # the 2-month course; Cambridge PDF words are always inside it
STOP = set(stopwords.words("english"))
BLOCK = {
    "fuck", "fucking", "shit", "bitch", "cunt", "dick", "pussy", "cock", "porn",
    "nigga", "nigger", "fag", "faggot", "slut", "whore", "ass", "asshole", "bastard",
    "damn", "crap", "piss", "tits", "boob", "boobs", "dildo", "wank", "twat", "horny",
    "lol", "omg", "wtf", "lmao", "ok", "okay", "yeah", "hey", "uh", "um", "hmm",
}
# level by serial position (1-based)
LEVELS = [
    ("A1", 1000), ("A2", 2500), ("B1", 5000),
    ("B2", 8000), ("C1", 11500), ("C2", 15000), ("BONUS", 10 ** 9),
]
POS_NAME = {"n": "noun", "v": "verb", "a": "adjective", "s": "adjective", "r": "adverb"}


def level_of(i):
    for name, upto in LEVELS:
        if i <= upto:
            return name
    return "BONUS"


def load_cambridge(vocab):
    """Clean OCR rows from data/cambridge_raw.jsonl -> {word: {bn, def, syn}}."""
    import difflib
    import glob
    lines = []
    for fn in sorted(glob.glob(os.path.join(HERE, "data", "cambridge_raw*.jsonl"))):
        lines += [json.loads(l) for l in open(fn, encoding="utf-8")]
    lines.sort(key=lambda x: x["page"])
    if not lines:
        return {}
    vlist = sorted(vocab)
    cache = {}

    def fix(tok):
        tok = re.sub(r"[^a-z\- ]", "", tok.lower().replace("~", "")).strip(" -")
        if not tok or tok in vocab or " " in tok:
            return tok
        if tok not in cache:
            m = difflib.get_close_matches(tok, vlist, n=1, cutoff=0.8)
            cache[tok] = m[0] if m else ""
        return cache[tok]

    out = {}
    for page in lines:
        for r in page["rows"]:
            w = fix(r["word"])
            if not w or " " in w or w == "word" or len(w) < 2:
                continue
            bn = re.sub(r"[~|_]", "", r["bn"]).strip(" ,;")
            bn = re.sub(r"[A-Za-z]+", "", bn).strip(" ,;")
            meaning = r["meaning"].replace("~", "").strip()
            syn = []
            for s in re.split(r"[,;]", r["syn"]):
                s = fix(s)
                if s and s != w and s not in syn and len(s) > 1:
                    syn.append(s)
            if w in out:   # repeated word: merge synonyms, keep first Bangla
                out[w]["syn"] += [s for s in syn if s not in out[w]["syn"]]
                continue
            out[w] = {"bn": bn, "def": meaning, "syn": syn[:6]}
    return out


def is_lemma(w):
    return any(l.name() == w for s in wn.synsets(w) for l in s.lemmas())


KEEP = set("""building meeting training feeling beginning opening writing reading painting
wedding ceiling clothing housing funding spelling shopping parking swimming cooking learning
understanding setting marketing engineering teaching hearing warning recording offering drawing
crossing landing planning morning evening nothing something anything everything left news thanks
series species physics economics politics mathematics clothes glasses goods headquarters savings
earnings surroundings outskirts data media police people""".split())
BLOCK |= set("""john la ii iii iv re non anti pro hi wow mr mrs ms dr st jr inc vs etc tv uk
china trump james david michael paul peter george smith jane mary chris tom bob joe ben sam
ll don em ve ma pa mm id el en ft min mac sub ex mike henry martin harry lee frank matt jimmy nick
max jack miller ford jersey brazil japan google twitter amazon android christ bible kinda dude
bullshit gay sexy rape suck racist berlin jay mo oxford anna km cd jean cant carter""".split())
IRREGULAR = set("""done taken heard held gone built spent kept sold paid known given seen written broken
chosen grown drawn thrown fallen understood laid lost told felt met brought bought caught taught fought
won ran began begun came became went saw took gave ate driven drove rose wore wrote spoke broke flew hid
hidden struck stuck led fed fled meant sent lent bent dealt slept sought sang sung swam stole stolen
forgot forgotten froze frozen shook shaken woke woken""".split())
BLOCK |= {"men", "women"}
ADJ_KEEP = set("""interesting interested boring bored exciting excited amazing amazed surprised surprising
tired tiring married worried pleased limited advanced experienced qualified related skilled detailed
complicated confused confusing scared frightened embarrassed satisfied disappointed annoyed relaxed
relaxing shocked shocking crowded talented balanced dedicated sophisticated educated organised
organized concerned determined increasing existing following leading missing remaining
outstanding""".split())


def first_pos(w):
    for s in wn.synsets(w):
        if any(l.name() == w for l in s.lemmas()):
            return s.pos()
    return None


def lemmatize(w):
    if w in STOP:
        v = wn.morphy(w, wn.VERB)
        return v if v and v != w else w
    if w in KEEP:
        return w
    fp = first_pos(w)
    # -ing / -ed forms: use the verb base when the base is about as common (trying -> try, decided -> decide)
    if (w.endswith("ing") or w.endswith("ed") or w in IRREGULAR) and w not in ADJ_KEEP:
        for m in wn._morphy(w, wn.VERB):
            if m != w and len(m) > 1 and is_lemma(m):
                return m
    if fp not in ("a", "s"):
        for pos in (wn.VERB, wn.NOUN):
            for m in wn._morphy(w, pos):      # all base-form candidates (years -> year)
                if m != w and len(m) > 1 and is_lemma(m):
                    return m
    if is_lemma(w):
        return w
    for pos in (wn.ADJ, wn.ADV):
        m = wn.morphy(w, pos)
        if m and is_lemma(m):
            return m
    return None


def wn_info(w, common):
    syns = [s for s in wn.synsets(w) if any(l.name() == w for l in s.lemmas())]
    if not syns:
        return "", "", "", []
    first = syns[0]
    pos = POS_NAME.get(first.pos(), "")
    definition = first.definition()
    example = ""
    for s in syns[:4]:
        for ex in s.examples():
            if re.search(r"\b" + re.escape(w), ex, re.I):
                example = ex
                break
        if example:
            break
    out = []
    for s in syns[:3]:
        for l in s.lemmas():
            n = l.name().lower()
            if n != w and "_" not in n and "-" not in n and n in common and n not in out:
                out.append(n)
    return pos, definition, example, out[:5]


def main(out_path=None, use_cambridge=True):
    raw = top_n_list("en", 80000)
    vocab = {w for w in raw if w.isalpha() and w.isascii()}
    cam = load_cambridge(vocab) if use_cambridge else {}
    cam = {w: v for w, v in cam.items() if w not in BLOCK}

    seen, freq_words = set(cam), []
    for w in raw:
        if not (w.isalpha() and w.isascii() and len(w) > 1) or w in BLOCK:
            continue
        lem = lemmatize(w)
        if lem and lem != w:            # workings -> working -> work
            lem = lemmatize(lem) or lem
        if not lem or len(lem) < 2 or lem in seen or lem in BLOCK:
            continue
        seen.add(lem)
        freq_words.append(lem)
        if len(freq_words) + len(cam) >= TOTAL:
            break
    # course = all Cambridge words + most frequent other words, up to COURSE, ordered easy -> hard
    n_fill = max(0, COURSE - len(cam))
    course = sorted(list(cam) + freq_words[:n_fill], key=lambda w: -zipf_frequency(w, "en"))
    bonus = sorted(freq_words[n_fill:], key=lambda w: -zipf_frequency(w, "en"))
    words = course + bonus
    common = set(words)

    # hand-written Bangla: data/bn_*.txt, one "word|meaning1, meaning2" per line
    bn_core = {}
    ddir = os.path.join(HERE, "data")
    for fn in sorted(os.listdir(ddir)) if os.path.isdir(ddir) else []:
        if fn.startswith("bn_") and fn.endswith(".txt"):
            for line in open(os.path.join(ddir, fn), encoding="utf-8"):
                if "|" in line:
                    k, v = line.strip().split("|", 1)
                    bn_core[k.strip().lower()] = {"bn": v.strip()}

    out = []
    for i, w in enumerate(words, 1):
        if w in STOP:
            pos, d, ex, syn = "", "", "", []
        else:
            pos, d, ex, syn = wn_info(w, common)
        core = bn_core.get(w, {})
        c = cam.get(w)
        if c:
            merged_syn = c["syn"] + [s for s in syn if s not in c["syn"]]
            core = {"bn": c["bn"] or core.get("bn", ""), "def": c["def"] or d, "syn": merged_syn[:6]}
        out.append({
            "id": i,
            "word": w,
            "level": level_of(i),
            "pos": core.get("pos", pos),
            "bn": core.get("bn", ""),
            "def": core.get("def", d),
            "example": core.get("ex", ex),
            "syn": core.get("syn", syn),
            "zipf": round(zipf_frequency(w, "en"), 2),
            "source": "cambridge" if c else "",
        })
    os.makedirs(os.path.join(HERE, "data"), exist_ok=True)
    with open(out_path or os.path.join(HERE, "data", "words.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    have_bn = sum(1 for x in out if x["bn"])
    have_syn = sum(1 for x in out if x["syn"])
    in_course_bn = sum(1 for x in out[:COURSE] if x["bn"])
    print(f"words={len(out)} cambridge={len(cam)} bangla={have_bn} (course {in_course_bn}/{COURSE}) synonyms={have_syn}")
    return out


if __name__ == "__main__":
    main()
