/* Vocab Master — static (GitHub Pages) version.
   All learner data lives in this browser's localStorage; several names can share one device. */
(() => {
  "use strict";
  // ------------------------------------------------------------ constants
  const SET_SIZE = 20, PASS = 85, CHUNK = 500;
  const SRS = [1, 3, 7, 14, 30, 60];
  const LEVELS = [["A1", "Beginner", 1000], ["A2", "Elementary", 2500], ["B1", "Intermediate", 5000],
    ["B2", "Upper-Intermediate", 8000], ["C1", "Advanced", 11500], ["C2", "Pro", 15000], ["BONUS", "Extra", 20000]];
  const LEVEL_NAME = Object.fromEntries(LEVELS.map(l => [l[0], l[1]]));
  const DEF_WORDS = 15000, DEF_DAYS = 60;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fmt = n => Number(n || 0).toLocaleString("en-US");
  const iso = d => { const z = new Date(d); z.setMinutes(z.getMinutes() - z.getTimezoneOffset()); return z.toISOString().slice(0, 10); };
  const today = () => iso(new Date());
  const addDays = (s, n) => { const d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return iso(d); };
  const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 864e5);
  const levelOf = serial => (LEVELS.find(l => serial <= l[2]) || LEVELS[LEVELS.length - 1])[0];
  const levelRange = code => { const i = LEVELS.findIndex(l => l[0] === code); return [i ? LEVELS[i - 1][2] + 1 : 1, LEVELS[i][2]]; };

  // ------------------------------------------------------------ storage
  const LS = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } },
    set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  };
  let users = LS.get("vm.users", {});          // name -> profile
  let meName = LS.get("vm.me", null);
  const bnCache = LS.get("vm.bn", {});         // word -> Bangla (auto-translated or user-edited)
  const saveUsers = () => LS.set("vm.users", users);
  const me = () => users[meName];
  function newProfile(name) {
    return { name, created: today(), start: today(), targetWords: DEF_WORDS, targetDays: DEF_DAYS,
      progress: {}, sets: {}, exams: [], activity: {} };
  }

  // ------------------------------------------------------------ word data
  let INDEX = null;               // [[word, bn], ...]; serial = position + 1
  const chunks = {};
  let wordSerial = null;
  const indexP = fetch("data/index.json").then(r => r.json());   // start downloading straight away
  const awlP = fetch("data/awl.json").then(r => r.json()).catch(() => ({}));
  async function loadIndex() {
    if (INDEX) return;
    const [ix, awl] = await Promise.all([indexP, awlP]);
    INDEX = ix; AWL = awl;
    wordSerial = new Map(INDEX.map((w, i) => [w[0], i + 1]));
  }
  // Academic Word List (Coxhead 2000): word -> sublist 1..10
  let AWL = {};
  const awlSerials = k => Object.keys(AWL).filter(w => !k || AWL[w] === k).map(w => wordSerial.get(w)).filter(Boolean).sort((a, b) => a - b);
  const awlTag = w => w.awl ? `<span class="tag awl" title="Academic Word List, sublist ${w.awl}">AWL ${w.awl}</span>` : "";
  async function chunk(k) {
    if (!chunks[k]) chunks[k] = fetch(`data/c${String(k).padStart(2, "0")}.json`).then(r => r.json());
    return chunks[k];
  }
  async function word(serial) {
    const c = await chunk(Math.floor((serial - 1) / CHUNK));
    const r = c[(serial - 1) % CHUNK];
    return { id: serial, serial, word: r[0], pos: r[1], bn: bnCache[r[0]] || r[2], def: r[3], example: r[4], syn: r[5] || [],
      level: levelOf(serial), awl: AWL[r[0]] || 0 };
  }
  const words = serials => Promise.all(serials.map(word));
  const totalSets = () => Math.ceil(INDEX.length / SET_SIZE);
  const setSerials = n => { const a = []; for (let s = (n - 1) * SET_SIZE + 1; s <= Math.min(n * SET_SIZE, INDEX.length); s++) a.push(s); return a; };

  async function translate(w) {
    if (w.bn) return w.bn;
    if (bnCache[w.word]) return (w.bn = bnCache[w.word]);
    try {
      const r = await (await fetch("https://api.mymemory.translated.net/get?langpair=en|bn&q=" + encodeURIComponent(w.word))).json();
      const t = (r.responseData && r.responseData.translatedText || "").trim();
      if (t && t.toLowerCase() !== w.word) { bnCache[w.word] = t; LS.set("vm.bn", bnCache); w.bn = t; w.auto = true; }
    } catch (_) {}
    return w.bn || "";
  }

  // ------------------------------------------------------------ learner stats
  function nextSet(p = me()) { let n = 1; while (p.sets[n]) n++; return n; }
  const xpTotal = p => Object.values(p.activity).reduce((a, b) => a + b, 0);
  function addXp(x) { const p = me(), d = today(); p.activity[d] = (p.activity[d] || 0) + x; }
  function streak(p = me()) {
    let d = today(), s = 0;
    if (!p.activity[d]) d = addDays(d, -1);
    while (p.activity[d] > 0) { s++; d = addDays(d, -1); }
    return s;
  }
  function plan(p = me()) {
    const day_no = Math.max(1, daysBetween(p.start, today()) + 1);
    const week = Math.floor((day_no - 1) / 7) + 1;
    const per_day = Math.ceil(p.targetWords / p.targetDays);
    const learnedDays = Object.values(p.progress).map(x => x.l).filter(Boolean);
    const learned = learnedDays.length;
    const should = Math.min(p.targetWords, per_day * day_no);
    const week_start = addDays(p.start, (week - 1) * 7);
    return { day_no, week, per_day, sets_per_day: Math.ceil(per_day / SET_SIZE), learned,
      today_learned: learnedDays.filter(d => d === today()).length, should, behind: Math.max(0, should - learned),
      week_start, week_end: addDays(week_start, 6), exam_day: today() >= addDays(week_start, 6) };
  }
  function weekWordSerials(week, p = me()) {
    const a = addDays(p.start, (week - 1) * 7), b = addDays(a, 6);
    return Object.entries(p.progress).filter(([, x]) => x.l && x.l >= a && x.l <= b)
      .map(([w]) => wordSerial.get(w)).filter(Boolean);
  }
  function dueSerials(limit = 60) {
    return Object.entries(me().progress).filter(([, x]) => x.d && x.d <= today())
      .sort((a, b) => a[1].d.localeCompare(b[1].d)).slice(0, limit).map(([w]) => wordSerial.get(w)).filter(Boolean);
  }
  function board() {
    const wk = addDays(today(), -6);
    return Object.values(users).map(p => {
      const pl = plan(p), nxt = nextSet(p), sets = Object.values(p.sets);
      const t1s = sets.map(s => s.t1).filter(x => x != null);
      const last = p.exams[p.exams.length - 1];
      const best = p.exams.length ? Math.max(...p.exams.map(e => Math.round(e.score * 100 / e.total))) : null;
      const days = Object.keys(p.activity).filter(d => p.activity[d] > 0).sort();
      return { name: p.name, xp: xpTotal(p), xp_week: Object.entries(p.activity).filter(([d]) => d >= wk).reduce((a, [, v]) => a + v, 0),
        learned: pl.learned, next_set: nxt, level: levelOf((nxt - 1) * SET_SIZE + 1), streak: streak(p),
        exam: last ? Math.round(last.score * 100 / last.total) : null, exam_week: last && last.week, best,
        t1: t1s.length ? Math.round(t1s.reduce((a, b) => a + b, 0) / t1s.length) : null,
        day_no: pl.day_no, behind: pl.behind, pct: Math.min(100, pl.learned / p.targetWords * 100),
        active_today: days[days.length - 1] === today() };
    });
  }
  function saveResult(mode, n, results, score, total) {
    const p = me(), t = today();
    for (const r of results) {
      const w = r.word, x = p.progress[w];
      let box = x ? x.b : 0;
      box = r.ok ? (x ? Math.min(box + 1, SRS.length) : 1) : (x ? 1 : 0);
      const due = addDays(t, SRS[Math.max(box - 1, 0)]);
      if (mode === "meaning" && !x) { if (r.ok) p.progress[w] = { b: 1, d: due, l: t, c: 1, w: 0 }; continue; }
      if (!x) continue;
      x.b = box; x.d = due; r.ok ? x.c++ : x.w++;
    }
    score = Math.max(0, Math.min(score, total));
    const pct = Math.round(score / Math.max(total, 1) * 100), passed = pct >= PASS;
    if (mode === "meaning" && passed) p.sets[n] = { t1: Math.max(pct, (p.sets[n] && p.sets[n].t1) || 0), t2: p.sets[n] && p.sets[n].t2, done: t };
    if (mode === "synonym" && p.sets[n]) p.sets[n].t2 = pct;
    if (mode === "exam") p.exams.push({ week: n, date: t, score, total });
    addXp(score * 2 + (passed ? 20 : 0));
    saveUsers();
    return { passed };
  }

  // ------------------------------------------------------------ sound / speech / confetti
  function speak(t) {
    if (!window.speechSynthesis) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t);
    u.lang = "en-GB"; u.rate = 0.9;
    const v = speechSynthesis.getVoices().find(v => v.lang === "en-GB");
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-say]"); if (b) { e.preventDefault(); speak(b.dataset.say); } });
  let ac;
  function beep(ok) {
    try { if (navigator.vibrate) navigator.vibrate(ok ? 18 : [45, 40, 45]); } catch (_) {}
    try {
      ac = ac || new AudioContext();
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = ok ? 880 : 220; o.type = ok ? "sine" : "square";
      g.gain.setValueAtTime(0.08, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.25);
      o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.25);
    } catch (_) {}
  }
  function confetti() {
    const c = document.createElement("canvas");
    Object.assign(c.style, { position: "fixed", inset: 0, pointerEvents: "none", zIndex: 99 });
    c.width = innerWidth; c.height = innerHeight; document.body.appendChild(c);
    const x = c.getContext("2d"), cols = ["#0c8a6a", "#ff7a45", "#ffd166", "#4f7cff", "#e94f8a"];
    const P = Array.from({ length: 140 }, () => ({ x: innerWidth / 2, y: innerHeight / 3, vx: (Math.random() - .5) * 14, vy: Math.random() * -12 - 2, c: cols[Math.random() * 5 | 0], s: Math.random() * 6 + 4 }));
    let t = 0;
    (function f() { x.clearRect(0, 0, c.width, c.height); P.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += .35; x.fillStyle = p.c; x.fillRect(p.x, p.y, p.s, p.s * .6); }); if (++t < 120) requestAnimationFrame(f); else c.remove(); })();
  }

  // ------------------------------------------------------------ answer checking
  const normBn = s => (s || "").normalize("NFC").toLowerCase()
    .replace(/[‌‍\s.,;:!?'"()\-–—।]/g, "")
    .replace(/ী/g, "ি").replace(/ূ/g, "ু").replace(/ণ/g, "ন").replace(/[ষশ]/g, "স").replace(/ং/g, "ঙ").replace(/ঁ/g, "");
  const normEn = s => (s || "").toLowerCase().trim().replace(/[^a-z]/g, "");
  const alts = bn => (bn || "").split(/[,;/।]|\bor\b/).map(x => x.replace(/\(.*?\)/g, "").trim()).filter(Boolean);
  function checkBn(input, bn) {
    const a = normBn(input);
    if (!a) return false;
    return alts(bn).some(m => { const b = normBn(m); return b && (a === b || (a.length >= 2 && b.length >= 2 && ((b.includes(a) && a.length >= b.length * 0.6) || a.includes(b)))); });
  }
  // Bangla answers may be typed with English letters (bari -> বাড়ি); graded a little loosely
  function checkBnTyped(raw, bn) {
    if (!/[a-z]/i.test(raw) || !window.bnPhonetic) return checkBn(raw, bn);
    const conv = window.bnPhonetic(raw);
    if (checkBn(conv, bn)) return true;
    const L = window.bnPhonetic.loose, y = L(normBn(conv));
    return !!y && alts(bn).some(m => { const x = L(normBn(m)); return x && (x === y || (y.length >= 2 && ((x.includes(y) && y.length >= x.length * 0.6) || y.includes(x)))); });
  }
  function checkEn(input, w) {
    const a = normEn(input), b = normEn(w);
    if (!a) return false;
    if (a === b) return true;
    const stem = x => x.replace(/(ing|ed|es|s)$/, "");
    return a.length > 3 && stem(a) === stem(b);
  }

  // ------------------------------------------------------------ pages
  const app = () => $("#app");
  const btn = (href, t, primary, extra = "") => `<a class="btn ${primary ? "primary" : ""} ${extra}" href="${href}">${t}</a>`;

  function pageWho() {
    const names = Object.keys(users).sort((a, b) => a.localeCompare(b));
    app().innerHTML = `<div class="card narrow who">
      <h1>👋 তুমি কে?</h1>
      <p class="muted">নাম লেখো — তোমার progress, XP আর exam এই নামে এই ব্রাউজারে সেভ হবে, আর Leaderboard এ দেখাবে।</p>
      <form class="search-page show" id="whoForm"><input name="name" maxlength="30" placeholder="তোমার নাম" required autofocus>
        <button class="btn primary">শুরু করো →</button></form>
      ${names.length ? `<p class="muted">আগে থেকে আছো? নাম চাপো:</p><div class="names">${names.map(n => `<button class="btn" data-name="${esc(n)}">${esc(n)}</button>`).join("")}</div>` : ""}
      <p><a href="#/top">🏆 Leaderboard দেখো</a></p></div>`;
    const go = n => {
      n = n.split(/\s+/).join(" ").trim().slice(0, 30);
      if (!n) return;
      const found = Object.keys(users).find(k => k.toLowerCase() === n.toLowerCase());
      if (!found) users[n] = newProfile(n);
      meName = found || n; LS.set("vm.me", meName); saveUsers();
      location.hash = sessionStorage.getItem("vm.after") || "#/";
    };
    $("#whoForm").onsubmit = e => { e.preventDefault(); go(e.target.name.value); };
    $$("[data-name]").forEach(b => b.onclick = () => go(b.dataset.name));
  }

  const QUOTES = [
    ["A little progress each day adds up to big results.", "Unknown"],
    ["The limits of my language mean the limits of my world.", "Ludwig Wittgenstein"],
    ["Learning never exhausts the mind.", "Leonardo da Vinci"],
    ["Success is the sum of small efforts, repeated day in and day out.", "Robert Collier"],
    ["One language sets you in a corridor for life. Two languages open every door along the way.", "Frank Smith"],
    ["It does not matter how slowly you go as long as you do not stop.", "Confucius"],
    ["Words are, of course, the most powerful drug used by mankind.", "Rudyard Kipling"],
    ["The expert in anything was once a beginner.", "Helen Hayes"],
    ["Discipline is choosing between what you want now and what you want most.", "Abraham Lincoln (attributed)"],
    ["Don't watch the clock; do what it does. Keep going.", "Sam Levenson"],
  ];
  const dayNum = () => Math.floor(new Date(today() + "T00:00:00") / 864e5);

  function countUp(root) {
    $$("[data-count]", root).forEach(el => {
      const end = +el.dataset.count, t0 = performance.now(), dur = 900;
      const tick = t => { const k = Math.min(1, (t - t0) / dur); el.textContent = fmt(Math.round(end * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    requestAnimationFrame(() => $$("[data-w]", root).forEach(el => { el.style.width = el.dataset.w + "%"; }));
    $$("[data-ring]", root).forEach(el => { const v = Math.min(100, +el.dataset.ring); requestAnimationFrame(() => el.style.strokeDashoffset = String(301.6 * (1 - v / 100))); });
  }

  const revealIO = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add("in"); revealIO.unobserve(e.target); }
  }), { rootMargin: "0px 0px -8% 0px" }) : null;
  function reveal(root) {
    $$(".rv", root).forEach((el, i) => {
      if (!revealIO) return el.classList.add("in");
      el.style.transitionDelay = Math.min(i, 4) * 60 + "ms";
      revealIO.observe(el);
    });
  }

  async function pageHome() {
    const p = plan(), pr = me(), nxt = nextSet(), due = dueSerials(9999).length, xp = xpTotal(pr);
    const exams = pr.exams.slice(-4).reverse(), weekDone = pr.exams.some(e => e.week === p.week);
    const weekCount = weekWordSerials(p.week).length;
    const b = board().sort((x, y) => y.xp - x.xp || y.learned - x.learned);
    const myRank = b.findIndex(r => r.name === meName) + 1;
    const curLevel = levelOf((nxt - 1) * SET_SIZE + 1);
    const lv = LEVELS.map(([code, name]) => {
      const [lo, hi] = levelRange(code); const tot = Math.min(hi, INDEX.length) - lo + 1;
      const got = Object.entries(pr.progress).filter(([w, x]) => x.l && (s => s >= lo && s <= hi)(wordSerial.get(w))).length;
      return { code, name, tot, got };
    });
    const awlWords = Object.keys(AWL), awlTot = awlWords.length, awlGot = awlWords.filter(w => pr.progress[w] && pr.progress[w].l).length;
    const h = new Date().getHours();
    const greet = h < 5 ? "Burning the midnight oil" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : h < 21 ? "Good evening" : "Good night";
    const dateLine = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const todayPct = Math.min(100, p.today_learned / p.per_day * 100);
    const days7 = Array.from({ length: 7 }, (_, k) => addDays(today(), k - 6));
    const xp7 = days7.map(d => pr.activity[d] || 0), max7 = Math.max(20, ...xp7);
    const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const q = QUOTES[dayNum() % QUOTES.length];
    const [lo, hi] = levelRange(curLevel);
    const wotdSerial = lo + (dayNum() * 7919) % (Math.min(hi, INDEX.length) - lo + 1);
    const left = Math.max(0, p.per_day - p.today_learned);
    const examIn = Math.max(0, daysBetween(today(), p.week_end));
    const pctTotal = Math.min(100, p.learned / pr.targetWords * 100);
    const podium = [b[1], b[0], b[2]];
    const medal = ["🥈", "🥇", "🥉"], place = [2, 1, 3];

    app().innerHTML = `
    <div class="install-bar" id="installBar" ${installEvt && !localStorage.getItem("vm.noinstall") ? "" : "hidden"}><span>📲</span><b>Install Vocab Master on your phone: opens like an app, works offline</b><button class="btn primary" id="installBtn">Install</button><button class="btn ghost" id="installX" aria-label="Close">✕</button></div>

    <section class="mast rv">
      <div class="mast-top"><span>${dateLine}</span><span>Week ${p.week} · Vol. ${Math.ceil(p.day_no / 7) || 1}</span></div>
      <div class="mast-body">
        <div class="mast-main">
          <p class="hello">${greet}, <mark>${esc(meName)}</mark></p>
          <h1 class="mast-day">Day <em data-count="${p.day_no}">0</em><span class="of">of ${pr.targetDays}</span></h1>
          <p class="sub">Goal: <b>${fmt(pr.targetWords)}</b> words in <b>${pr.targetDays}</b> days · <b>${p.per_day}</b> words a day (${p.sets_per_day} sets)</p>
          <div class="ruler" title="${pctTotal.toFixed(1)}% of your goal"><i data-w="${pctTotal}"></i></div>
          <div class="ruler-cap"><span><b data-count="${p.learned}">0</b> words learned</span><span>${p.behind ? `<span class="warn">${fmt(p.behind)} behind</span>` : `<span class="ok">on track ✔</span>`}</span><span>${fmt(pr.targetWords)}</span></div>
          <div class="hero-btns">${btn(`#/learn/${nxt}`, `Start Set ${nxt} →`, 1, "ink")} ${due ? btn("#/review", `Review · ${due}`) : ""} ${btn("#/top", "🏆 Leaderboard")}</div>
        </div>
        <div class="stamp-wrap">
          <div class="stamp ${left ? "" : "done"}">
            <svg viewBox="0 0 120 120" class="ring"><circle cx="60" cy="60" r="48" class="ring-bg"/><circle cx="60" cy="60" r="48" class="ring-fg" data-ring="${todayPct}"/></svg>
            <div class="ring-txt"><b data-count="${p.today_learned}">0</b><small>of ${p.per_day} today</small></div>
          </div>
          <p class="ring-note">${left ? `${left} words to go` : "Today's goal done 🎉"}</p>
        </div>
      </div>
    </section>

    <section class="tickets rv">
      <div class="ticket t-fire"><small>streak</small><b><span data-count="${streak()}">0</span><i>days</i></b><span class="t-ico">🔥</span></div>
      <div class="ticket t-xp"><small>total XP</small><b data-count="${xp}">0</b><span class="t-ico">⚡</span></div>
      <div class="ticket t-due"><small>reviews due</small><b data-count="${due}">0</b><span class="t-ico">🔁</span></div>
      <div class="ticket t-rank"><small>leaderboard</small><b>${myRank ? "#" + myRank : "—"}</b><span class="t-ico">🏆</span></div>
    </section>

    <section class="trio">
      <article class="entry rv" id="wotd">
        <header class="entry-head"><span class="kicker">Word of the Day</span><span class="entry-no">No. ${dayNum() % 1000}</span></header>
        <div class="sk sk-title"></div><div class="sk sk-line"></div><div class="sk sk-line short"></div><div class="sk sk-line"></div>
      </article>
      <article class="graph rv">
        <header><span class="kicker">Last 7 days</span><b>${fmt(xp7.reduce((a, c) => a + c, 0))} XP</b></header>
        <div class="chart7">${xp7.map((v, k) => `<div class="c7"><span class="c7v">${v || ""}</span><i style="height:0" data-h="${v / max7 * 100}" class="${days7[k] === today() ? "now" : ""}"></i><small>${wd[new Date(days7[k] + "T00:00:00").getDay()]}</small></div>`).join("")}</div>
      </article>
      <article class="note rv">
        <span class="pin"></span>
        <span class="kicker">Quote of the Day</span>
        <blockquote>${esc(q[0])}</blockquote><p class="who">— ${esc(q[1])}</p>
      </article>
    </section>

    <section class="duo">
      <article class="exam rv">
        <div class="exam-stamp ${weekDone ? "ok" : examIn === 0 ? "now" : ""}">${weekDone ? "DONE" : examIn === 0 ? "TODAY" : `<b>${examIn}</b><small>day${examIn === 1 ? "" : "s"} left</small>`}</div>
        <span class="kicker">Week ${p.week} Exam</span>
        <h2>${weekDone ? "Exam finished — well done" : examIn === 0 ? "Your weekly exam is today" : `Exam on ${new Date(p.week_end + "T00:00:00").toLocaleDateString("en-GB", { weekday: "long" })}`}</h2>
        <p>Every word you learned from ${p.week_start} to ${p.week_end}: so far <b>${weekCount}</b>. Up to 100 questions, meanings and synonyms.</p>
        ${btn("#/exam", p.exam_day ? "Take the exam" : "Practice now", p.exam_day && !weekDone, p.exam_day && !weekDone ? "pulse" : "")}
        ${exams.length ? `<div class="scores">${exams.map(e => { const pc = Math.round(e.score / e.total * 100); return `<div class="sc"><i style="height:${pc}%"></i><b>${pc}%</b><small>W${e.week}</small></div>`; }).join("")}</div>` : ""}
      </article>
      <article class="steps-card rv">
        <span class="kicker">How each set works</span>
        <ol class="timeline">
          <li><b>Learn</b><span>20 words, one at a time, with Bangla meaning, 🔊 sound and an example</span></li>
          <li><b>Test 1</b><span>20 Bangla → English, then 20 English → Bangla. ${PASS}% opens the next set</span></li>
          <li><b>Test 2</b><span>Synonyms of the words you got right</span></li>
          <li><b>Review</b><span>Words return after 1, 3, 7, 14 and 30 days</span></li>
        </ol>
      </article>
    </section>

    <section class="rv"><div class="sec-head"><span class="kicker">IELTS Practice</span></div>
      <div class="folders">
        <a class="folder f1" href="#/academic"><span class="tab">AWL</span><span class="pi">🎓</span><b>Academic Word List</b><small>The words IELTS Reading and Writing use most</small><div class="bar"><i data-w="${awlGot / Math.max(awlTot, 1) * 100}"></i></div><em>${awlGot} / ${awlTot}</em></a>
        <a class="folder f2" href="#/listen"><span class="tab">Listening</span><span class="pi">🎧</span><b>Spelling test</b><small>Hear a word and type it. One wrong letter loses the mark.</small></a>
        <a class="folder f3" href="#/review"><span class="tab">Review</span><span class="pi">🔁</span><b>Spaced review</b><small>${due ? `${due} words are waiting for you` : "Nothing due right now"}</small></a>
        <a class="folder f4" href="#/exam"><span class="tab">Exam</span><span class="pi">📝</span><b>Weekly exam</b><small>${weekCount} words learned this week</small></a>
      </div></section>

    <section class="board-card rv">
      <div class="sec-head"><span class="kicker">Leaderboard</span>${myRank ? `<span class="muted">you are #${myRank} of ${b.length}</span>` : ""}</div>
      <div class="podium">${podium.map((r, i) => r ? `<div class="pod p${place[i]} ${r.name === meName ? "me" : ""}"><span class="pm">${medal[i]}</span><b>${esc(r.name)}</b><small>${fmt(r.xp)} XP · ${r.level}</small><div class="step">${place[i]}</div></div>` : `<div class="pod p${place[i]} empty"><span class="pm">·</span><b>—</b><small>open spot</small><div class="step">${place[i]}</div></div>`).join("")}</div>
      ${b.length > 3 ? `<ol class="rest" start="4">${b.slice(3, 6).map(r => `<li class="${r.name === meName ? "me" : ""}"><b>${esc(r.name)}</b><span>${fmt(r.xp)} XP</span></li>`).join("")}</ol>` : ""}
      ${btn("#/top", "Full leaderboard →")}
    </section>

    <section class="stairs-card rv">
      <div class="sec-head"><span class="kicker">Levels · A1 → Pro</span><span class="muted">${fmt(INDEX.length)} words, easy to hard</span></div>
      <div class="stairs">${lv.map((l, i) => `<a class="stair ${l.code === curLevel ? "here" : ""} ${l.got >= l.tot ? "full" : ""}" href="#/sets/${l.code}" style="--h:${22 + i * 11}%">
        ${l.code === curLevel ? `<span class="flag">You are here</span>` : ""}
        <div class="riser"><i data-hh="${l.got / l.tot * 100}"></i></div>
        <b>${l.code}</b><small>${l.name}</small><em>${fmt(l.got)}/${fmt(l.tot)}</em></a>`).join("")}</div>
    </section>`;

    countUp(app());
    reveal(app());
    requestAnimationFrame(() => {
      $$(".c7 i").forEach(el => { el.style.height = Math.max(3, +el.dataset.h) + "%"; });
      $$("[data-hh]").forEach(el => { el.style.height = Math.max(0, +el.dataset.hh) + "%"; });
    });
    word(wotdSerial).then(wotd => {
      const box = $("#wotd"); if (!box) return;
      const ex = wotd.example ? esc(wotd.example).replace(new RegExp("\\b(" + wotd.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\w*)", "i"), "<mark>$1</mark>") : "";
      box.innerHTML = `<header class="entry-head"><span class="kicker">Word of the Day</span><span class="entry-no">${wotd.level}${wotd.awl ? " · AWL " + wotd.awl : ""}</span></header>
        <h3 class="entry-word"><a href="#/word/${wotd.serial}">${esc(wotd.word)}</a> <button class="say" data-say="${esc(wotd.word)}" aria-label="Pronounce">🔊</button></h3>
        <p class="entry-pos">${wotd.pos || ""}</p>
        ${wotd.def ? `<p class="entry-def"><span>1.</span> ${esc(wotd.def)}</p>` : ""}
        ${ex ? `<p class="entry-ex">“${ex}”</p>` : ""}
        <button class="reveal-bn" id="wotdBn" type="button"><span>${esc(wotd.bn || "…")}</span><small>tap to see Bangla</small></button>
        ${wotd.syn.length ? `<p class="entry-syn"><span>syn.</span> ${esc(wotd.syn.slice(0, 4).join(" · "))}</p>` : ""}`;
      box.classList.add("fade-in");
      $("#wotdBn").onclick = e => e.currentTarget.classList.add("open");
      if (!wotd.bn) translate(wotd).then(t => { const e = $("#wotdBn span"); if (e) e.textContent = t || "—"; });
    }).catch(() => { const box = $("#wotd"); if (box) box.innerHTML = "<span class='kicker'>Word of the Day</span><p class='muted'>Could not load right now.</p>"; });
  }

  function pageSets(level = "A1") {
    if (!LEVEL_NAME[level]) level = "A1";
    const [lo, hi] = levelRange(level), nxt = nextSet(), sets = me().sets;
    const first = Math.floor((lo - 1) / SET_SIZE) + 1, last = Math.floor((Math.min(hi, INDEX.length) - 1) / SET_SIZE) + 1;
    let grid = "";
    for (let n = first; n <= last; n++) {
      const d = sets[n];
      grid += n <= nxt
        ? `<a class="set ${d ? "done" : ""} ${n === nxt ? "next" : ""}" href="#/learn/${n}"><b>${n}</b>${d ? `<small>T1 ${d.t1}%${d.t2 != null ? ` · T2 ${d.t2}%` : ""}</small>` : n === nxt ? "<small>এখন</small>" : ""}</a>`
        : `<span class="set lock"><b>${n}</b><small>🔒</small></span>`;
    }
    app().innerHTML = `<div class="tabs">${LEVELS.map(([c, nm]) => `<a href="#/sets/${c}" class="${c === level ? "on" : ""}">${c} <small>${nm}</small></a>`).join("")}</div>
      <h1>${level} · ${LEVEL_NAME[level]}</h1><p class="muted">প্রতিটা সেট ২০ শব্দ। আগের সেটের Test 1 এ ${PASS}% পেলে পরেরটা খুলবে।</p>
      <div class="setgrid">${grid}</div>`;
  }

  function guardSet(n) {
    if (!(n >= 1 && n <= totalSets())) { location.hash = "#/"; return false; }
    if (n > nextSet()) { location.hash = `#/learn/${nextSet()}`; return false; }
    return true;
  }

  async function pageLearn(n) {
    if (!guardSet(n)) return;
    const ws = await words(setSerials(n));
    app().innerHTML = `
    <div class="head-row"><h1>Set ${n} <small class="muted">· ${ws[0].level} · শব্দ ${ws[0].serial}–${ws[ws.length - 1].serial}</small></h1>
      <div><button class="btn" id="viewAll">সব একসাথে দেখো</button>${btn(`#/test/${n}`, "Test 1 দাও →", 1)}</div></div>
    <div id="one" class="one">
      <div class="one-top"><span id="oPos"></span><label class="hidebn"><input type="checkbox" id="oHide"> বাংলা লুকাও (ট্যাপ করে দেখো)</label></div>
      <div class="bar"><i id="oBar"></i></div>
      <div class="flash card" id="oCard">
        <div class="f-word"><b id="oWord"></b> <button class="say big" id="oSay">🔊</button></div>
        <div class="f-meta"><i id="oPosTag" class="pos"></i> <span id="oAwl"></span></div>
        <div class="f-bn" id="oBn"></div><div class="f-def" id="oDef"></div><div class="f-ex" id="oEx"></div><div class="f-syn" id="oSyn"></div>
      </div>
      <div class="one-nav"><button class="btn" id="oPrev">← আগেরটা</button><button class="btn primary big" id="oNext">পরেরটা →</button></div>
      <p class="muted center kbd-hint">কিবোর্ড: → পরেরটা · ← আগেরটা · Space = উচ্চারণ শোনো</p>
      <p class="muted center touch-hint">👈 সোয়াইপ করে পরেরটা · 👉 আগেরটা</p>
      <div id="oDone" class="center" hidden><h2>🎉 ${ws.length}টা শব্দ দেখা শেষ!</h2><a class="btn" href="" id="oAgain">আবার দেখো</a>${btn(`#/test/${n}`, "মুখস্থ হয়েছে → Test 1", 1, "big")}</div>
    </div>
    <div id="all" hidden><div class="wordlist">${ws.map((w, i) => `<div class="wcard"><div class="wtop"><span class="num">${i + 1}</span><b class="en">${esc(w.word)}</b>
      <button class="say" data-say="${esc(w.word)}">🔊</button>${w.pos ? `<i class="pos">${w.pos}</i>` : ""}${awlTag(w)}</div>
      <div class="bn" data-bn="${i}">${esc(w.bn || "…")}</div>${w.def ? `<div class="def">${esc(w.def)}</div>` : ""}
      ${w.example ? `<div class="ex">“${esc(w.example)}”</div>` : ""}${w.syn.length ? `<div class="syn">≈ ${esc(w.syn.join(", "))}</div>` : ""}</div>`).join("")}</div>
      <div class="center">${btn(`#/test/${n}`, "মুখস্থ হয়েছে → Test 1", 1, "big")}</div></div>`;
    let i = 0;
    const set = (id, v) => { const e = $(id); e.textContent = v || ""; e.hidden = !v; };
    async function show() {
      const w = ws[i];
      $("#oDone").hidden = true; $("#oCard").hidden = false;
      $("#oPos").textContent = `${i + 1}/${ws.length}`;
      $("#oBar").style.width = ((i + 1) / ws.length * 100) + "%";
      $("#oWord").textContent = w.word; set("#oPosTag", w.pos); $("#oAwl").innerHTML = awlTag(w);
      const bn = $("#oBn"); bn.textContent = w.bn || "অর্থ আনা হচ্ছে…"; bn.classList.toggle("blur", $("#oHide").checked);
      set("#oDef", w.def); set("#oEx", w.example ? `“${w.example}”` : ""); set("#oSyn", w.syn.length ? "Synonyms: " + w.syn.join(", ") : "");
      $("#oPrev").disabled = i === 0;
      const card = $("#oCard"); card.classList.remove("pop"); void card.offsetWidth; card.classList.add("pop");
      speak(w.word);
      if (!w.bn) { await translate(w); if (ws[i] === w) bn.textContent = w.bn || "(অর্থ পাওয়া যায়নি)"; }
    }
    const next = () => { if (i < ws.length - 1) { i++; show(); } else { $("#oCard").hidden = true; $("#oDone").hidden = false; $("#oBar").style.width = "100%"; } };
    const prev = () => { if (i > 0) { i--; show(); } };
    $("#oNext").onclick = next; $("#oPrev").onclick = prev;
    $("#oSay").onclick = () => speak(ws[i].word);
    $("#oBn").onclick = e => e.currentTarget.classList.remove("blur");
    $("#oHide").onchange = e => $("#oBn").classList.toggle("blur", e.target.checked);
    $("#oAgain").onclick = e => { e.preventDefault(); i = 0; show(); };
    keyHandler = e => {
      if ($("#one").hidden) return;
      if (e.key === "ArrowRight") next(); else if (e.key === "ArrowLeft") prev();
      else if (e.key === " ") { e.preventDefault(); speak(ws[i].word); }
    };
    let sx = null, sy = null;
    $("#oCard").addEventListener("touchstart", e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    $("#oCard").addEventListener("touchend", e => {
      if (sx === null) return;
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) dx < 0 ? next() : prev();
      sx = null;
    });
    $("#viewAll").onclick = async () => {
      const toAll = $("#all").hidden;
      $("#all").hidden = !toAll; $("#one").hidden = toAll;
      $("#viewAll").textContent = toAll ? "একটা একটা করে দেখো" : "সব একসাথে দেখো";
      if (toAll) for (const [k, w] of ws.entries()) if (!w.bn) { await translate(w); $(`[data-bn="${k}"]`).textContent = w.bn || "—"; }
    };
    show();
  }

  // ---------------- quiz
  function distractors(exclude, k = 400) {
    const out = [], ex = new Set(exclude);
    for (let t = 0; t < k * 2 && out.length < k; t++) { const w = INDEX[Math.random() * INDEX.length | 0][0]; if (!ex.has(w)) out.push(w); }
    return out;
  }
  function buildQuestions(mode, ws, pool) {
    const synQ = w => {
      if (!w.syn || !w.syn.length) return null;
      const right = w.syn[Math.random() * w.syn.length | 0];
      const bad = shuffle(pool.filter(p => p !== w.word && !w.syn.includes(p))).slice(0, 3);
      return { w, type: "syn", prompt: w.word, right, opts: shuffle([right, ...bad]) };
    };
    const meanQ = w => w.bn ? (Math.random() < 0.5 ? { w, type: "en2bn", prompt: w.word } : { w, type: "bn2en", prompt: w.bn }) : { w, type: "def2en", prompt: w.def || w.word };
    if (mode === "meaning") {
      const p1 = [], p2 = [];
      for (const w of ws) {
        if (w.bn) { p1.push({ w, type: "bn2en", prompt: w.bn, part: 1 }); p2.push({ w, type: "en2bn", prompt: w.word, part: 2 }); }
        else p1.push({ w, type: "def2en", prompt: w.def || w.word, part: 1 });
      }
      return shuffle(p1).concat(shuffle(p2));
    }
    const qs = [];
    for (const w of ws) {
      if (mode === "synonym") { const q = synQ(w); if (q) qs.push(q); }
      else if (mode === "listen") qs.push({ w, type: "listen", prompt: w.word });
      else if (mode === "exam") qs.push((Math.random() < 0.3 && synQ(w)) || meanQ(w));
      else qs.push(meanQ(w));
    }
    return shuffle(qs);
  }

  async function pageQuiz(mode, n) {
    let ws, title;
    if (mode === "meaning" || mode === "synonym") {
      if (!guardSet(n)) return;
      ws = await words(setSerials(n));
      title = mode === "meaning" ? `Set ${n} · Test 1 — অর্থ লেখো` : `Set ${n} · Test 2 — Synonym`;
    } else if (mode === "review") { ws = await words(dueSerials()); title = "Review — ভুলে যাওয়ার আগে"; }
    else if (mode === "awl") {
      if (!(n >= 1 && n <= 10)) { location.hash = "#/academic"; return; }
      ws = shuffle(await words(awlSerials(n))).slice(0, 20); title = `Academic Words · Sublist ${n} Test`;
    } else if (mode === "listen") {
      const known = Object.keys(me().progress).map(w => wordSerial.get(w)).filter(Boolean);
      const pool = known.length >= 10 ? known : setSerials(Math.max(1, nextSet() - 1)).concat(setSerials(nextSet()));
      ws = await words(shuffle(pool).slice(0, 20)); title = "🎧 Listening Spelling Test";
    }
    else { n = n || plan().week; ws = shuffle(await words(weekWordSerials(n))).slice(0, 100); title = `Week ${n} Exam`; }
    app().innerHTML = `
    <div class="head-row"><h1>${title}</h1><div class="qmeta"><span id="qpos"></span> · ✔ <span id="qok">0</span> · ✘ <span id="qbad">0</span></div></div>
    <div class="bar"><i id="qbar" style="width:0"></i></div>
    <div id="quiz" class="quiz card"><div id="qprompt" class="qprompt"></div><div id="qhint" class="muted"></div>
      <form id="qform" autocomplete="off"><div id="bnPrev" class="bn-prev" hidden aria-live="polite"></div><input id="qin" placeholder="উত্তর লেখো…" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="go"><button class="btn primary">Submit</button></form>
      <div id="qopts" class="opts"></div><div id="qfeed" class="feed"></div>
      <div class="qbtns"><button id="qright" class="btn ghost" hidden>আমি ঠিকই লিখেছিলাম ✔</button><button id="qnext" class="btn primary" hidden>পরেরটা → (Enter)</button></div></div>
    <div id="qdone" class="card done" hidden><h2 id="dtitle"></h2><p id="dscore" class="score"></p><div id="dwrong"></div><div id="dbtns" class="qbtns"></div></div>`;
    const missing = ws.filter(w => !w.bn);
    if (missing.length && mode !== "synonym" && mode !== "listen") {
      $("#qprompt").textContent = `বাংলা অর্থ আনা হচ্ছে… (${missing.length})`;
      for (const w of missing) await translate(w);
    }
    let qs = buildQuestions(mode, ws, distractors(ws.map(w => w.word)));
    const box = $("#quiz");
    if (!qs.length) {
      box.innerHTML = (mode === "review" ? "<h2>🎉 আজ কোনো review বাকি নেই!</h2>" : mode === "exam" ? "<h2>এই সপ্তাহে এখনো কোনো শব্দ শেখা হয়নি।</h2><p>আগে কিছু সেট শেষ করো।</p>" : "<h2>এই সেটে synonym নেই।</h2>")
        + (mode === "synonym" ? btn(`#/learn/${n + 1}`, `পরের সেট: Set ${n + 1} →`, 1) : btn("#/", "Dashboard", 1));
      return;
    }
    const firstTry = new Map(), retry = [], total = qs.length;
    let i = 0, ok = 0, bad = 0, cur, answered = false;
    const inp = $("#qin"), form = $("#qform"), subB = $("#qform button"), opts = $("#qopts"), feed = $("#qfeed"), nextB = $("#qnext"), rightB = $("#qright");
    function show() {
      if (i >= qs.length) { if (retry.length) qs = qs.concat(shuffle(retry.splice(0))); else return finish(); }
      cur = qs[i]; answered = false;
      $("#qpos").textContent = `${Math.min(i + 1, qs.length)}/${qs.length}`;
      $("#qbar").style.width = (i / qs.length * 100) + "%";
      feed.innerHTML = ""; nextB.hidden = rightB.hidden = true;
      const t = cur.type;
      $("#qprompt").innerHTML = t === "syn"
        ? `<span class="tag">Synonym</span> <b>${esc(cur.prompt)}</b> <button class="say" data-say="${esc(cur.prompt)}">🔊</button><div class="q-sub">এর মতো একই অর্থের শব্দ কোনটা?</div>`
        : t === "en2bn" ? `${cur.part === 2 && !(qs[i - 1] && qs[i - 1].part === 2) ? `<div class="part-banner">✔ Part 1 শেষ! এবার Part 2: English দেখে বাংলা লেখো</div>` : ""}<span class="tag">${cur.part ? `Part ${cur.part} · ` : ""}English → বাংলা</span> <b>${esc(cur.prompt)}</b> <button class="say" data-say="${esc(cur.prompt)}">🔊</button>`
        : t === "listen" ? `<span class="tag">Listen → write</span> <button type="button" class="say listen-btn" data-say="${esc(cur.prompt)}">🔊</button><div class="q-sub">Type the word you hear. In IELTS Listening a spelling mistake = wrong answer.</div>`
        : t === "bn2en" ? `<span class="tag">${cur.part ? `Part ${cur.part} · ` : ""}বাংলা → English</span> <b class="bnq">${esc(cur.prompt)}</b>`
        : `<span class="tag">Definition → English</span> <span class="defq">${esc(cur.prompt)}</span>`;
      $("#qhint").textContent = t === "en2bn" ? "বাংলা অর্থ লেখো · English অক্ষরে লিখলেই বাংলা হবে (bari → বাড়ি), কিবোর্ড বদলাতে হবে না" : "";
      if (t === "syn") {
        form.hidden = true; opts.hidden = false;
        opts.innerHTML = cur.opts.map((o, k) => `<button class="opt" data-o="${esc(o)}"><kbd>${k + 1}</kbd> ${esc(o)}</button>`).join("");
      } else {
        form.hidden = false; opts.hidden = true; inp.value = ""; inp.readOnly = false; subB.textContent = "Submit";
        inp.placeholder = t === "en2bn" ? "বাংলায় লেখো…" : "type in English…";
        const bnMode = t === "en2bn", prev = $("#bnPrev");
        inp.lang = bnMode ? "bn" : "en"; inp.setAttribute("inputmode", "text");
        if (prev) { prev.hidden = !bnMode; prev.textContent = "বাংলা এখানে দেখাবে"; prev.classList.remove("has"); }
        if (bnMode) inp.placeholder = "English অক্ষরে লেখো: bari, shundor…";
        inp.focus({ preventScroll: true });
        if (t === "listen") setTimeout(() => speak(cur.w.word), 250);
      }
    }
    function grade(good, given) {
      answered = true;
      const w = cur.w, key = w.word + "|" + cur.type;
      if (!firstTry.has(key)) { firstTry.set(key, { word: w.word, ok: good }); good ? ok++ : bad++; }
      if (!good) retry.push(cur);
      $("#qok").textContent = ok; $("#qbad").textContent = bad;
      beep(good);
      const ans = cur.type === "syn" ? cur.right : cur.type === "en2bn" ? w.bn : w.word;
      feed.innerHTML = (good ? `<div class="good">✔ ঠিক!</div>` : `<div class="wrong">✘ সঠিক উত্তর: <b>${esc(ans)}</b></div>`)
        + `<div class="ans-card"><b>${esc(w.word)}</b> — ${esc(w.bn || "")}${w.syn.length ? `<br><small>≈ ${esc(w.syn.join(", "))}</small>` : ""}</div>`;
      if (!good && cur.type !== "syn" && given) rightB.hidden = false;
      nextB.hidden = cur.type !== "syn"; inp.readOnly = true; subB.textContent = "পরেরটা →";
      if (cur.type === "syn" || !matchMedia("(hover:none)").matches) nextB.focus({ preventScroll: true });
      $$(".opt", opts).forEach(b => { b.disabled = true; if (b.dataset.o === cur.right) b.classList.add("right"); });
      if (cur.type !== "bn2en") speak(w.word);
    }
    inp.addEventListener("input", () => {
      const prev = $("#bnPrev");
      if (!prev || !cur || cur.type !== "en2bn" || answered) return;
      const v = inp.value, b = /[a-z]/i.test(v) && window.bnPhonetic ? window.bnPhonetic(v) : v;
      prev.textContent = b.trim() ? b : "বাংলা এখানে দেখাবে"; prev.classList.toggle("has", !!b.trim());
    });
    form.onsubmit = e => {
      e.preventDefault();
      if (answered) return next();
      const v = inp.value; if (!v.trim()) return;
      grade(cur.type === "en2bn" ? checkBnTyped(v, cur.w.bn) : cur.type === "listen" ? normEn(v) === normEn(cur.w.word) : checkEn(v, cur.w.word), v);
    };
    opts.onclick = e => {
      const b = e.target.closest(".opt"); if (!b || answered) return;
      if (b.dataset.o !== cur.right) b.classList.add("bad");
      grade(b.dataset.o === cur.right, b.dataset.o);
    };
    rightB.onclick = () => {
      const rec = firstTry.get(cur.w.word + "|" + cur.type);
      if (rec && !rec.ok) { rec.ok = true; ok++; bad--; }
      retry.pop();
      $("#qok").textContent = ok; $("#qbad").textContent = bad; rightB.hidden = true;
      const wr = feed.querySelector(".wrong"); if (wr) wr.outerHTML = `<div class="good">✔ ঠিক ধরা হলো</div>`;
    };
    function next() { i++; show(); }
    nextB.onclick = next;
    keyHandler = e => {
      if (answered && e.key === "Enter" && document.activeElement !== inp) { e.preventDefault(); next(); }
      if (!answered && cur && cur.type === "syn" && /^[1-4]$/.test(e.key)) { const b = $$(".opt", opts)[+e.key - 1]; if (b) b.click(); }
    };
    function finish() {
      box.hidden = true; $("#qdone").hidden = false; $("#qbar").style.width = "100%";
      const agg = new Map();
      for (const r of firstTry.values()) agg.set(r.word, (agg.has(r.word) ? agg.get(r.word) : true) && r.ok);
      const results = [...agg].map(([word, ok]) => ({ word, ok }));
      const pct = Math.round(ok / total * 100);
      const { passed } = saveResult(mode, n, results, ok, total);
      $("#dtitle").textContent = passed ? "🎉 দারুণ!" : "আরেকবার চেষ্টা করো 💪";
      $("#dscore").textContent = `${ok} / ${total} (${pct}%)`;
      const wrong = results.filter(r => !r.ok).map(r => ws.find(w => w.word === r.word)).filter(Boolean);
      $("#dwrong").innerHTML = wrong.length ? `<h3>ভুল হওয়া শব্দ</h3><ul class="wronglist">${wrong.map(w => `<li><b>${esc(w.word)}</b> — ${esc(w.bn)}</li>`).join("")}</ul>` : "";
      $("#dbtns").innerHTML = mode === "meaning"
        ? (passed ? btn(`#/syn/${n}`, "Test 2: Synonym →", 1) + btn(`#/learn/${n + 1}`, `Set ${n + 1}`)
          : btn(`#/learn/${n}`, "আবার পড়ো") + btn(`#/test/${n}?r=${Date.now()}`, "আবার Test 1", 1) + `<p class="muted">পরের সেটে যেতে ${PASS}% লাগবে (${Math.ceil(total * PASS / 100)}/${total})।</p>`)
        : mode === "synonym" ? btn(`#/learn/${n + 1}`, `পরের সেট: Set ${n + 1} →`, 1) + btn("#/", "Dashboard")
        : mode === "awl" ? btn(`#/awl/${n}?r=${Date.now()}`, "Another test", 1) + btn(`#/academic/${n}`, `Sublist ${n} words`) + (n < 10 ? btn(`#/academic/${n + 1}`, `Sublist ${n + 1} →`) : "")
        : mode === "listen" ? btn(`#/listen?r=${Date.now()}`, "Another 20 words", 1) + btn("#/", "Dashboard")
        : btn("#/", "Dashboard", 1);
      if (passed) confetti();
    }
    show();
  }

  // ---------------- Academic Word List
  async function pageAcademic(k) {
    const pr = me().progress, known = w => pr[w] && pr[w].l;
    if (!(k >= 1 && k <= 10)) {
      const subs = Array.from({ length: 10 }, (_, i) => { const ws = Object.keys(AWL).filter(w => AWL[w] === i + 1); return { k: i + 1, tot: ws.length, got: ws.filter(known).length }; });
      const got = subs.reduce((a, s) => a + s.got, 0), tot = subs.reduce((a, s) => a + s.tot, 0);
      app().innerHTML = `<section class="card"><h1>🎓 Academic Word List</h1>
        <p>The <b>AWL</b> (Coxhead, 2000) is the set of word families that appear most often in university texts, which is exactly the kind of text IELTS Academic Reading uses. Using these words correctly in Writing Task 1 and 2 also raises your <i>Lexical Resource</i> score.</p>
        <div class="bar big"><i data-w="${got / Math.max(tot, 1) * 100}"></i></div>
        <p class="muted"><b data-count="${got}">0</b> / ${tot} AWL words learned · Sublist 1 = most frequent, Sublist 10 = least</p>
        <div class="hero-btns">${btn("#/listen", "🎧 Listening spelling test")}</div></section>
        <div class="levels">${subs.map(s => `<a class="lv" href="#/academic/${s.k}"><b>Sublist ${s.k}</b><span>${s.tot} words</span><div class="bar"><i data-w="${s.got / Math.max(s.tot, 1) * 100}"></i></div><small>${s.got} / ${s.tot} learned</small></a>`).join("")}</div>`;
      countUp(app()); return;
    }
    const ws = await words(awlSerials(k));
    app().innerHTML = `<div class="head-row"><h1>🎓 AWL Sublist ${k} <small class="muted">· ${ws.length} words</small></h1>
      <div>${btn("#/academic", "← All sublists")} ${btn(`#/awl/${k}`, "Take a 20-word test →", 1)}</div></div>
      <p class="muted">Tap 🔊 to hear a word, tap the word to open its page. ✔ = already learned.</p>
      <div class="wordlist">${ws.map((w, i) => `<div class="wcard"><div class="wtop"><span class="num">${known(w.word) ? "✔" : i + 1}</span><a class="en" href="#/word/${w.serial}"><b>${esc(w.word)}</b></a>
        <button class="say" data-say="${esc(w.word)}">🔊</button>${w.pos ? `<i class="pos">${w.pos}</i>` : ""}<span class="tag">${w.level}</span></div>
        <div class="bn" data-bn="${i}">${esc(w.bn || "…")}</div>${w.def ? `<div class="def">${esc(w.def)}</div>` : ""}
        ${w.syn.length ? `<div class="syn">≈ ${esc(w.syn.slice(0, 5).join(", "))}</div>` : ""}</div>`).join("")}</div>
      <div class="center">${btn(`#/awl/${k}`, "Take a 20-word test →", 1, "big")}</div>`;
    for (const [i, w] of ws.entries()) if (!w.bn) { await translate(w); const e = $(`[data-bn="${i}"]`); if (!e) return; e.textContent = w.bn || "—"; }
  }

  function pageTop(by = "xp") {
    const SORTS = { xp: ["xp", "মোট XP"], week: ["xp_week", "এই সপ্তাহের XP"], words: ["learned", "শেখা শব্দ"], exam: ["best", "সেরা Exam %"], streak: ["streak", "Streak"] };
    if (!SORTS[by]) by = "xp";
    const f = SORTS[by][0];
    const rows = board().sort((a, b) => (b[f] || 0) - (a[f] || 0) || b.xp - a.xp || a.name.localeCompare(b.name));
    app().innerHTML = `<h1>🏆 Leaderboard</h1>
      <p class="muted">এই ডিভাইসে যারা নাম দিয়ে পড়ে, তাদের মধ্যে তুলনা।</p>
      <div class="tabs">${Object.entries(SORTS).map(([k, v]) => `<a href="#/top/${k}" class="${k === by ? "on" : ""}">${v[1]}</a>`).join("")}</div>
      ${rows.length ? "" : `<p class="muted">এখনো কেউ নেই। ${btn("#/who", "নাম দিয়ে শুরু করো", 1)}</p>`}
      <div class="board">${rows.map((r, i) => `
        <div class="brow ${r.name === meName ? "me" : ""} ${["gold", "silver", "bronze"][i] || ""}">
          <div class="rank">${["🥇", "🥈", "🥉"][i] || i + 1}</div>
          <div class="who-col"><b>${esc(r.name)}</b>${r.name === meName ? ` <span class="tag">তুমি</span>` : ""}${r.active_today ? `<span class="dot" title="আজ পড়েছে"></span>` : ""}
            <div class="sub">Level <b>${r.level}</b> · Set ${r.next_set} চলছে · Day ${r.day_no} · ${r.behind ? `<span class="warn">${fmt(r.behind)} শব্দ পিছিয়ে</span>` : `<span class="ok">ঠিক পথে ✔</span>`}</div>
            <div class="bar"><i style="width:${r.pct}%"></i></div></div>
          <div class="nums">
            <div><b>${fmt(r.xp)}</b><small>XP</small></div><div><b>${fmt(r.learned)}</b><small>শব্দ</small></div>
            <div><b>${r.exam != null ? r.exam + "%" : "—"}</b><small>শেষ Exam${r.exam_week ? ` (W${r.exam_week})` : ""}</small></div>
            <div><b>${r.t1 != null ? r.t1 + "%" : "—"}</b><small>Test 1 গড়</small></div><div><b>🔥${r.streak}</b><small>streak</small></div>
          </div></div>`).join("")}</div>`;
  }

  async function pageSearch(q = "") {
    q = q.trim();
    let hits = [];
    if (q) {
      const ql = q.toLowerCase();
      INDEX.forEach(([w, bn], k) => { if (w.startsWith(ql) || (bn && bn.includes(q)) || (bnCache[w] || "").includes(q)) hits.push(k + 1); });
      hits.sort((a, b) => (INDEX[b - 1][0] === ql) - (INDEX[a - 1][0] === ql) || a - b);
      hits = hits.slice(0, 60);
    }
    const ws = await words(hits);
    app().innerHTML = `<h1>🔎 ${esc(q || "শব্দ খোঁজো")}</h1>
      <form class="search-page show" id="sForm"><input name="q" value="${esc(q)}" placeholder="English বা বাংলা শব্দ লেখো…" autofocus><button class="btn primary">খোঁজো</button></form>
      ${q && !ws.length ? `<p class="muted">কিছু পাওয়া যায়নি।</p>` : ""}
      <div class="results">${ws.map(w => `<a class="res" href="#/word/${w.serial}"><b>${esc(w.word)}</b> <i class="pos">${w.pos}</i> <span class="tag">${w.level}</span>
        <span class="bn">${esc(w.bn)}</span>${w.syn.length ? `<small class="muted">≈ ${esc(w.syn.slice(0, 3).join(", "))}</small>` : ""}</a>`).join("")}</div>`;
    $("#sForm").onsubmit = e => { e.preventDefault(); location.hash = "#/search/" + encodeURIComponent(e.target.q.value); };
  }

  async function pageWord(serial) {
    if (!(serial >= 1 && serial <= INDEX.length)) { location.hash = "#/"; return; }
    const w = await word(serial), pr = me().progress[w.word], setNo = Math.floor((serial - 1) / SET_SIZE) + 1;
    if (!w.bn) await translate(w);
    app().innerHTML = `<div class="card wordpage">
      <h1>${esc(w.word)} <button class="say" data-say="${esc(w.word)}">🔊</button> <i class="pos">${w.pos}</i></h1>
      <p><span class="tag">${w.level}</span> ${awlTag(w)} শব্দ #${serial} · <a href="#/learn/${setNo}">Set ${setNo}</a></p>
      <div class="bn big">${esc(w.bn || "—")}</div>
      ${w.def ? `<p class="def">${esc(w.def)}</p>` : ""}${w.example ? `<p class="ex">“${esc(w.example)}”</p>` : ""}
      ${w.syn.length ? `<p class="syn">Synonyms: ${esc(w.syn.join(", "))}</p>` : ""}
      ${pr ? `<p class="muted">✔ ${pr.c} · ✘ ${pr.w} · পরের review: ${pr.d}</p>` : ""}
      <form class="edit" id="eForm"><label>বাংলা অর্থ ঠিক করো (কমা দিয়ে একাধিক):</label><input name="bn" value="${esc(w.bn)}"><button class="btn">Save</button></form></div>`;
    $("#eForm").onsubmit = e => { e.preventDefault(); bnCache[w.word] = e.target.bn.value.trim(); LS.set("vm.bn", bnCache); pageWord(serial); };
  }

  function pageSettings() {
    const p = me(), pl = plan();
    app().innerHTML = `<div class="card narrow"><h1>⚙ লক্ষ্য ঠিক করো</h1>
      <form class="form" id="setForm">
        <label>শুরুর তারিখ <input type="date" name="start" value="${p.start}"></label>
        <label>মোট কত শব্দ <input type="number" name="tw" value="${p.targetWords}" min="100" step="100"></label>
        <label>কত দিনে <input type="number" name="td" value="${p.targetDays}" min="7"></label>
        <button class="btn primary">Save</button></form>
      <p class="muted">এখন: প্রতিদিন ${pl.per_day} শব্দ = ${pl.sets_per_day} সেট। Week শুরু হয় শুরুর তারিখ থেকে, ৭ম দিনে exam।</p>
      <hr><h2>💾 Backup</h2><p class="muted">Progress শুধু এই ব্রাউজারে থাকে। অন্য ফোন/কম্পিউটারে নিতে Backup ফাইল নামাও, ওখানে Restore করো।</p>
      <button class="btn" id="bk">⬇ Backup নামাও</button> <label class="btn">⬆ Restore<input type="file" id="rs" accept=".json" hidden></label>
      <hr><p><a href="#/who">👤 অন্য নামে ঢোকো</a></p></div>`;
    $("#setForm").onsubmit = e => {
      e.preventDefault(); const f = e.target;
      if (/^\d{4}-\d{2}-\d{2}$/.test(f.start.value)) p.start = f.start.value;
      p.targetWords = Math.max(100, +f.tw.value || DEF_WORDS); p.targetDays = Math.max(7, +f.td.value || DEF_DAYS);
      saveUsers(); location.hash = "#/";
    };
    $("#bk").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ users, bn: bnCache }, null, 1)], { type: "application/json" }));
      a.download = `vocab-master-backup-${today()}.json`; a.click();
    };
    $("#rs").onchange = async e => {
      try {
        const d = JSON.parse(await e.target.files[0].text());
        if (!d.users) throw 0;
        Object.assign(users, d.users); Object.assign(bnCache, d.bn || {}); saveUsers(); LS.set("vm.bn", bnCache);
        alert("Restore হয়েছে ✔"); location.hash = "#/who";
      } catch (_) { alert("ফাইলটা ঠিক না।"); }
    };
  }

  // ------------------------------------------------------------ router
  let keyHandler = null;
  document.addEventListener("keydown", e => keyHandler && keyHandler(e));
  $("#topSearch").onsubmit = e => { e.preventDefault(); location.hash = "#/search/" + encodeURIComponent(e.target.q.value); };

  async function route() {
    keyHandler = null;
    const [path] = location.hash.replace(/^#/, "").split("?");
    const parts = path.split("/").filter(Boolean);
    const [page, arg] = [parts[0] || "", parts[1]];
    if (!me() && !["who", "top"].includes(page)) { sessionStorage.setItem("vm.after", location.hash || "#/"); location.hash = "#/who"; return; }
    const chip = $("#meChip");
    chip.hidden = !me(); if (me()) chip.textContent = `👤 ${meName} ⇄`;
    $$(".top nav a, .tabbar a").forEach(a => a.classList.toggle("active", a.getAttribute("href") === "#/" + page || (page === "" && a.getAttribute("href") === "#/")));
    try {
      await loadIndex();
      const A = app(); A.classList.remove("enter"); void A.offsetWidth; A.classList.add("enter");
      if (page === "") await pageHome();
      else if (page === "who") pageWho();
      else if (page === "sets") pageSets(arg);
      else if (page === "learn") await pageLearn(+arg);
      else if (page === "test") await pageQuiz("meaning", +arg);
      else if (page === "syn") await pageQuiz("synonym", +arg);
      else if (page === "review") await pageQuiz("review", 0);
      else if (page === "exam") await pageQuiz("exam", +arg || 0);
      else if (page === "top") pageTop(arg);
      else if (page === "academic") await pageAcademic(+arg);
      else if (page === "awl") await pageQuiz("awl", +arg);
      else if (page === "listen") await pageQuiz("listen", 0);
      else if (page === "search") await pageSearch(decodeURIComponent(arg || ""));
      else if (page === "word") await pageWord(+arg);
      else if (page === "settings") pageSettings();
      else location.hash = "#/";
    } catch (err) {
      console.error(err);
      app().innerHTML = `<div class="card"><h2>লোড হয়নি 😕</h2><p class="muted">ইন্টারনেট চেক করে আবার চেষ্টা করো।</p>${btn("#/", "আবার চেষ্টা", 1)}</div>`;
    }
    scrollTo(0, 0);
  }
  // light / dark theme (remembered)
  const themeBtn = $("#themeBtn");
  const setTheme = t => { document.documentElement.dataset.theme = t; localStorage.setItem("vm.theme", t); if (themeBtn) themeBtn.textContent = t === "dark" ? "☀" : "☾"; const m = $('meta[name="theme-color"]'); if (m) m.content = t === "dark" ? "#12161f" : "#faf7f0"; };
  setTheme(document.documentElement.dataset.theme || "light");
  if (themeBtn) themeBtn.onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  addEventListener("hashchange", route);
  // phones: no pinch-zoom (iOS ignores user-scalable=no), so the screen stays put
  document.addEventListener("gesturestart", e => e.preventDefault(), { passive: false });
  document.addEventListener("touchmove", e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  // installable app (works offline once opened)
  let installEvt = null;
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; const b = $("#installBar"); if (b && !localStorage.getItem("vm.noinstall")) b.hidden = false; });
  document.addEventListener("click", async e => {
    if (e.target.closest("#installBtn") && installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; $("#installBar").hidden = true; }
    if (e.target.closest("#installX")) { $("#installBar").hidden = true; localStorage.setItem("vm.noinstall", "1"); }
  });
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  route();
})();
