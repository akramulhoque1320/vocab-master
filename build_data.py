"""Build data/words.json: 20,000 IELTS-useful English words in serial (frequency) order.

Sources (free/open):
  - wordfreq (frequency ranking)
  - WordNet via NLTK (part of speech, definition, example, synonyms)
  - data/bn_core.json (hand-written Bangla meanings for the core words)
Run:  .venv\\Scripts\\python build_data.py
"""
import difflib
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


WN_FIX = {
    "despite": ("preposition", "without being affected by something; in spite of", "Despite the rain, we went out."),
    "regardless": ("adverb", "without paying attention to the present situation", "We will go regardless of the weather."),
}


def _same_root(a, b):
    """True for spelling variants / derived forms (usable~useable, percent~percentage)."""
    k = min(len(a), len(b))
    if k >= 4 and a[:max(4, k - 2)] == b[:max(4, k - 2)]:
        return True
    return difflib.SequenceMatcher(None, a, b).ratio() >= 0.8


def wn_info(w, common):
    """Part of speech, definition, example and synonyms from the senses in which
    the word is actually used most (WordNet sense-tagged counts), not just the
    first senses listed: 'major' -> adjective 'greater in importance', not the army rank."""
    def cnt(s):
        return sum(l.count() for l in s.lemmas() if l.name().lower() == w)
    syns = [s for s in wn.synsets(w) if any(l.name().lower() == w for l in s.lemmas())]
    if not syns:
        return "", "", "", []
    norm = lambda p: "a" if p == "s" else p
    by_pos = {}
    for k, s in enumerate(syns):      # tie-break by WordNet order
        by_pos.setdefault(norm(s.pos()), []).append((cnt(s), -k, s))
    tot = {p: sum(c for c, _, _ in v) for p, v in by_pos.items()}
    best_pos = norm(syns[0].pos())   # WordNet's first part of speech, unless another is clearly more common
    for p_ in tot:
        if tot[p_] >= max(3, 2.5 * tot[best_pos]) and tot[p_] > tot.get(best_pos, 0):
            best_pos = p_
    ranked = [s for _, _, s in sorted(by_pos[best_pos], key=lambda t: (-t[0], -t[1]))]
    top = cnt(ranked[0])
    # senses worth taking synonyms from: the main one, plus others used at least 1/3 as often
    main = [ranked[0]] + [s for s in ranked[1:3] if top and cnt(s) >= max(2, top / 3)]
    first = ranked[0]
    pos = POS_NAME.get(first.pos(), "")
    definition = first.definition()
    example = ""
    for s in ranked[:4]:
        for ex in s.examples():
            if re.search(r"\b" + re.escape(w), ex, re.I):
                example = ex
                break
        if example:
            break
    cands = {}
    for rank, s in enumerate(main):
        pool = [(l, False) for l in s.lemmas()]
        if norm(s.pos()) == "a" and rank == 0:     # adjectives: add close 'similar to' words
            pool += [(l, True) for t in s.similar_tos() for l in t.lemmas()]
        for l, near in pool:
            n = l.name().lower()
            if (n == w or not n.isalpha() or len(n) < 3 or n not in common or n in STOP
                    or _same_root(n, w)):
                continue
            z = zipf_frequency(n, "en")
            # rare or never-used-in-this-sense words make bad quiz answers (peanut, stochastic, stellar)
            if z < 3.0 or (near and (z < 4.2 or l.count() < 1)) or (not near and l.count() < 1 and z < 3.3):
                continue
            score = (len(main) - rank) * 10 + l.count() + z - (5 if near else 0)
            cands[n] = max(cands.get(n, 0), score)
    out = [n for n, _ in sorted(cands.items(), key=lambda t: -t[1])]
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
    # hand-checked synonyms: data/syn_*.txt, "word|syn1, syn2" (empty = no good synonym)
    syn_hand = {}
    for fn in sorted(os.listdir(ddir)) if os.path.isdir(ddir) else []:
        if fn.startswith("syn_") and fn.endswith(".txt"):
            for line in open(os.path.join(ddir, fn), encoding="utf-8"):
                if "|" in line and not line.startswith("#"):
                    k, v = line.strip().split("|", 1)
                    k = k.strip().lower()
                    syn_hand[k] = list(dict.fromkeys(x.strip() for x in v.split(",") if x.strip() and x.strip().lower() != k))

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
        if w in WN_FIX:                    # WordNet only knows a rare sense of these
            pos, d, ex = WN_FIX[w]
        if w in syn_hand:                  # hand-checked list wins over WordNet and OCR
            core = dict(core, syn=syn_hand[w])
        elif w in bn_core and not c:       # hand Bangla but no checked synonyms: better none than wrong ones
            core = dict(core, syn=[])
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
