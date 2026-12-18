/* Vocab Master front-end: TTS, Bangla auto-fill, quiz engine */
const VM = (() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------- speech
  function speak(t) {
    if (!window.speechSynthesis) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(t);
    u.lang = "en-GB"; u.rate = 0.9;
    const v = speechSynthesis.getVoices().find(v => v.lang === "en-GB");
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-say]");
    if (b) { e.preventDefault(); speak(b.dataset.say); }
  });

  // ---------- sounds
  let ac;
  function beep(ok) {
    try {
      ac = ac || new AudioContext();
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = ok ? 880 : 220; o.type = ok ? "sine" : "square";
      g.gain.setValueAtTime(0.08, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.25);
      o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.25);
    } catch (_) {}
  }

  // ---------- Bangla meanings missing -> fetch & cache on server
  async function fillMissingBn() {
    for (const el of $$("[data-id]")) {
      const bn = $(".bn.missing", el);
      if (!bn) continue;
      bn.textContent = "অর্থ আনা হচ্ছে…";
      try {
        const r = await (await fetch("/api/bn/" + el.dataset.id)).json();
        bn.textContent = r.bn || "(অর্থ পাওয়া যায়নি — নিজে লিখে নাও)";
        if (r.bn) bn.classList.remove("missing");
        if (r.auto) bn.insertAdjacentHTML("beforeend", ' <small class="auto">auto</small>');
      } catch (_) { bn.textContent = "(ইন্টারনেট নেই)"; }
    }
  }
  // ---------- learn: one word at a time
  async function learn(words) {
    let i = 0;
    const set = (id, v) => { const e = $(id); e.textContent = v || ""; e.hidden = !v; };
    async function ensureBn(w) {
      if (w.bn) return;
      try { w.bn = (await (await fetch("/api/bn/" + w.id)).json()).bn || ""; } catch (_) {}
    }
    async function show() {
      const w = words[i];
      $("#oDone").hidden = true; $("#oCard").hidden = false;
      $("#oPos").textContent = `${i + 1}/${words.length}`;
      $("#oBar").style.width = ((i + 1) / words.length * 100) + "%";
      $("#oWord").textContent = w.word;
      set("#oPosTag", w.pos);
      $("#oCam").hidden = !(w.source || "").includes("cambridge");
      const bn = $("#oBn");
      bn.textContent = w.bn || "অর্থ আনা হচ্ছে…";
      bn.classList.toggle("blur", $("#oHide").checked);
      set("#oDef", w.def);
      set("#oEx", w.example ? `“${w.example}”` : "");
      set("#oSyn", w.syn && w.syn.length ? "Synonyms: " + w.syn.join(", ") : "");
      $("#oPrev").disabled = i === 0;
      $("#oCard").classList.remove("pop"); void $("#oCard").offsetWidth; $("#oCard").classList.add("pop");
      speak(w.word);
      if (!w.bn) { await ensureBn(w); if (words[i] === w) bn.textContent = w.bn || "(অর্থ পাওয়া যায়নি)"; }
    }
    function next() {
      if (i < words.length - 1) { i++; show(); }
      else { $("#oCard").hidden = true; $("#oDone").hidden = false; $("#oBar").style.width = "100%"; }
    }
    function prev() { if (i > 0) { i--; show(); } }
    $("#oNext").onclick = next;
    $("#oPrev").onclick = prev;
    $("#oSay").onclick = () => speak(words[i].word);
    $("#oBn").onclick = e => e.currentTarget.classList.remove("blur");
    $("#oHide").onchange = e => $("#oBn").classList.toggle("blur", e.target.checked);
    $("#oAgain").onclick = e => { e.preventDefault(); i = 0; show(); };
    document.addEventListener("keydown", e => {
      if ($("#one").hidden) return;
      if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
      else if (e.key === " ") { e.preventDefault(); speak(words[i].word); }
    });
    // swipe on phones: left = next, right = previous
    let sx = null, sy = null;
    $("#oCard").addEventListener("touchstart", e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    $("#oCard").addEventListener("touchend", e => {
      if (sx === null) return;
      const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) dx < 0 ? next() : prev();
      sx = null;
    });
    $("#viewAll").onclick = () => {
      const all = $("#all").hidden;
      $("#all").hidden = !all; $("#one").hidden = all;
      $("#viewAll").textContent = all ? "একটা একটা করে দেখো" : "সব একসাথে দেখো";
      if (all) fillMissingBn();
    };
    show();
  }

  function toggleBn() {
    const b = $("#hideBn"); if (!b) return;
    b.onclick = () => { document.body.classList.toggle("nobn"); b.textContent = document.body.classList.contains("nobn") ? "বাংলা দেখাও" : "বাংলা লুকাও"; };
  }

  // ---------- answer checking
  const normBn = s => (s || "").normalize("NFC").toLowerCase()
    .replace(/[‌‍\s.,;:!?'"()\-–—।]/g, "")
    .replace(/ী/g, "ি").replace(/ূ/g, "ু").replace(/ৈ/g, "ৈ")
    .replace(/য়/g, "য়").replace(/ড়/g, "ড়").replace(/ঢ়/g, "ঢ়")
    .replace(/[ণ]/g, "ন").replace(/[ষশ]/g, "স").replace(/ং/g, "ঙ").replace(/ঁ/g, "");
  const normEn = s => (s || "").toLowerCase().trim().replace(/[^a-z]/g, "");
  const alts = bn => (bn || "").split(/[,;/।]|\bor\b/).map(x => x.replace(/\(.*?\)/g, "").trim()).filter(Boolean);

  function checkBn(input, bn) {
    const a = normBn(input);
    if (a.length < 1) return false;
    return alts(bn).some(m => {
      const b = normBn(m);
      return b && (a === b || (a.length >= 2 && b.length >= 2 && (b.includes(a) && a.length >= b.length * 0.6 || a.includes(b))));
    });
  }
  // Bangla answers may be typed with English letters (bari -> বাড়ি); graded a little loosely
  function checkBnTyped(raw, bn) {
    if (!/[a-z]/i.test(raw) || !window.bnPhonetic) return checkBn(raw, bn);
    const conv = window.bnPhonetic(raw);
    if (checkBn(conv, bn)) return true;
    const L = window.bnPhonetic.loose, y = L(normBn(conv));
    return !!y && alts(bn).some(m => { const x = L(normBn(m)); return x && (x === y || (y.length >= 2 && ((x.includes(y) && y.length >= x.length * 0.6) || y.includes(x)))); });
  }
  function checkEn(input, word) {
    const a = normEn(input), b = normEn(word);
    if (!a) return false;
    if (a === b) return true;
    const stem = x => x.replace(/(ing|ed|es|s)$/, "");
    return a.length > 3 && stem(a) === stem(b);
  }

  // ---------- quiz
  function buildQuestions(cfg) {
    const qs = [];
    const synQ = w => {
      if (!w.syn || !w.syn.length) return null;
      const right = w.syn[Math.random() * w.syn.length | 0];
      const bad = shuffle(cfg.pool.filter(p => p !== w.word && !w.syn.includes(p))).slice(0, 3);
      return { w, type: "syn", prompt: w.word, right, opts: shuffle([right, ...bad]) };
    };
    const meanQ = w => {
      if (w.bn && Math.random() < 0.5) return { w, type: "en2bn", prompt: w.word };
      if (w.bn) return { w, type: "bn2en", prompt: w.bn };
      return { w, type: "def2en", prompt: w.def || w.word };
    };
    if (cfg.mode === "meaning") {
      // Part 1: English word -> write Bangla.  Part 2: Bangla -> write English.
      const p1 = [], p2 = [];
      for (const w of cfg.words) {
        if (w.bn) { p1.push({ w, type: "bn2en", prompt: w.bn, part: 1 }); p2.push({ w, type: "en2bn", prompt: w.word, part: 2 }); }
        else p1.push({ w, type: "def2en", prompt: w.def || w.word, part: 1 });
      }
      return shuffle(p1).concat(shuffle(p2));
    }
    for (const w of cfg.words) {
      if (cfg.mode === "synonym") { const q = synQ(w); if (q) qs.push(q); }
      else if (cfg.mode === "exam") { const q = Math.random() < 0.3 ? synQ(w) : null; qs.push(q || meanQ(w)); }
      else qs.push(meanQ(w));
    }
    return shuffle(qs);
  }

  async function quiz(cfg) {
    const missing = cfg.words.filter(w => !w.bn);
    if (missing.length && cfg.mode !== "synonym") {
      $("#qprompt").textContent = `বাংলা অর্থ আনা হচ্ছে… (${missing.length})`;
      for (const w of missing) {
        try { w.bn = (await (await fetch("/api/bn/" + w.id)).json()).bn || ""; } catch (_) {}
      }
    }
    let qs = buildQuestions(cfg);
    const box = $("#quiz");
    if (!qs.length) {
      box.innerHTML = cfg.mode === "review" ? "<h2>🎉 আজ কোনো review বাকি নেই!</h2>"
        : cfg.mode === "exam" ? "<h2>এই সপ্তাহে এখনো কোনো শব্দ শেখা হয়নি।</h2><p>আগে কিছু সেট শেষ করো।</p>"
        : "<h2>এই সেটে synonym নেই।</h2>";
      box.insertAdjacentHTML("beforeend", `<a class="btn primary" href="${cfg.urls.home}">Dashboard</a>`);
      return;
    }
    const firstTry = new Map(); // id -> ok (first attempt only)
    const retry = [];
    let i = 0, ok = 0, bad = 0, total = qs.length, cur, lastOk = null, answered = false;
    const inp = $("#qin"), form = $("#qform"), subB = $("#qform button"), opts = $("#qopts"), feed = $("#qfeed"),
      nextB = $("#qnext"), rightB = $("#qright");

    function show() {
      if (i >= qs.length) {
        if (retry.length) { qs = qs.concat(shuffle(retry.splice(0))); }
        else return finish();
      }
      cur = qs[i]; answered = false;
      $("#qpos").textContent = `${Math.min(i + 1, qs.length)}/${qs.length}`;
      $("#qbar").style.width = (i / qs.length * 100) + "%";
      feed.innerHTML = ""; nextB.hidden = rightB.hidden = true;
      const t = cur.type;
      $("#qprompt").innerHTML = t === "syn"
        ? `<span class="tag">Synonym</span> <b>${esc(cur.prompt)}</b> <button class="say" data-say="${esc(cur.prompt)}">🔊</button><div class="q-sub">এর মতো একই অর্থের শব্দ কোনটা?</div>`
        : t === "en2bn" ? `${cur.part === 2 && !(qs[i - 1] && qs[i - 1].part === 2) ? `<div class="part-banner">✔ Part 1 শেষ! এবার Part 2: English দেখে বাংলা লেখো</div>` : ""}<span class="tag">${cur.part ? `Part ${cur.part} · ` : ""}English → বাংলা</span> <b>${esc(cur.prompt)}</b> <button class="say" data-say="${esc(cur.prompt)}">🔊</button>`
        : t === "bn2en" ? `<span class="tag">${cur.part ? `Part ${cur.part} · ` : ""}বাংলা → English</span> <b class="bnq">${esc(cur.prompt)}</b>`
        : `<span class="tag">Definition → EN</span> <span class="defq">${esc(cur.prompt)}</span>`;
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
      }
    }

    function grade(good, given) {
      answered = true; lastOk = good;
      const w = cur.w;
      if (!firstTry.has(w.id + cur.type)) {
        firstTry.set(w.id + cur.type, { id: w.id, ok: good });
        good ? ok++ : bad++;
      }
      if (!good) retry.push(cur);
      $("#qok").textContent = ok; $("#qbad").textContent = bad;
      beep(good);
      const ans = cur.type === "syn" ? cur.right : cur.type === "en2bn" ? w.bn : w.word;
      feed.innerHTML = (good ? `<div class="good">✔ ঠিক!</div>` : `<div class="wrong">✘ সঠিক উত্তর: <b>${esc(ans)}</b></div>`) +
        `<div class="ans-card"><b>${esc(w.word)}</b> — ${esc(w.bn || "")}${w.syn && w.syn.length ? `<br><small>≈ ${esc(w.syn.join(", "))}</small>` : ""}</div>`;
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
      const v = inp.value;
      if (!v.trim()) return;
      const good = cur.type === "en2bn" ? checkBnTyped(v, cur.w.bn) : checkEn(v, cur.w.word);
      grade(good, v);
    };
    opts.onclick = e => {
      const b = e.target.closest(".opt"); if (!b || answered) return;
      if (b.dataset.o !== cur.right) b.classList.add("bad");
      grade(b.dataset.o === cur.right, b.dataset.o);
    };
    rightB.onclick = () => {   // user says their answer was actually right
      const rec = firstTry.get(cur.w.id + cur.type);
      if (rec && !rec.ok) { rec.ok = true; ok++; bad--; }
      retry.pop();
      $("#qok").textContent = ok; $("#qbad").textContent = bad;
      rightB.hidden = true;
      feed.querySelector(".wrong")?.replaceWith(Object.assign(document.createElement("div"), { className: "good", textContent: "✔ ঠিক ধরা হলো" }));
    };
    function next() { i++; show(); }
    nextB.onclick = next;
    document.addEventListener("keydown", e => {
      if (answered && e.key === "Enter" && document.activeElement !== inp) { e.preventDefault(); next(); }
      if (!answered && cur && cur.type === "syn" && /^[1-4]$/.test(e.key)) $$(".opt", opts)[+e.key - 1]?.click();
    });

    async function finish() {
      box.hidden = true;
      const done = $("#qdone"); done.hidden = false;
      $("#qbar").style.width = "100%";
      // one result per word: correct only if every question about it was right first time
      const agg = new Map();
      for (const r of firstTry.values()) agg.set(r.id, (agg.get(r.id) ?? true) && r.ok);
      const results = [...agg].map(([id, ok]) => ({ id, ok }));
      const pct = Math.round(ok / total * 100);
      let res = {};
      try {
        res = await (await fetch("/api/result", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: cfg.mode, n: cfg.n, results, score: ok, total })
        })).json();
      } catch (_) {}
      const passed = res.passed ?? (pct >= (cfg.pass || 85));
      $("#dtitle").textContent = passed ? "🎉 দারুণ!" : "আরেকবার চেষ্টা করো 💪";
      $("#dscore").textContent = `${ok} / ${total} (${pct}%)`;
      const wrong = results.filter(r => !r.ok).map(r => cfg.words.find(w => w.id === r.id)).filter(Boolean);
      $("#dwrong").innerHTML = wrong.length ? `<h3>ভুল হওয়া শব্দ</h3><ul class="wronglist">${wrong.map(w => `<li><b>${esc(w.word)}</b> — ${esc(w.bn)}</li>`).join("")}</ul>` : "";
      const B = (href, t, p) => `<a class="btn ${p ? "primary" : ""}" href="${href}">${t}</a>`;
      let html = "";
      if (cfg.mode === "meaning") {
        html = passed ? B(cfg.urls.syn, "Test 2: Synonym →", 1) + B(cfg.urls.learnBase + (cfg.n + 1), `Set ${cfg.n + 1}`)
          : B(cfg.urls.learn, "আবার পড়ো") + B(cfg.urls.test1, "আবার Test 1", 1) + `<p class='muted'>পরের সেটে যেতে ${cfg.pass || 85}% লাগবে (${Math.ceil(total * (cfg.pass || 85) / 100)}/${total})।</p>`;
      } else if (cfg.mode === "synonym") {
        html = B(cfg.urls.learnBase + (cfg.n + 1), `পরের সেট: Set ${cfg.n + 1} →`, 1) + B(cfg.urls.home, "Dashboard");
      } else html = B(cfg.urls.home, "Dashboard", 1);
      $("#dbtns").innerHTML = html;
      if (passed) confetti();
    }
    show();
  }

  function confetti() {
    const c = document.createElement("canvas");
    Object.assign(c.style, { position: "fixed", inset: 0, pointerEvents: "none", zIndex: 99 });
    c.width = innerWidth; c.height = innerHeight; document.body.appendChild(c);
    const x = c.getContext("2d"), cols = ["#0c8a6a", "#ff7a45", "#ffd166", "#4f7cff", "#e94f8a"];
    const P = Array.from({ length: 140 }, () => ({ x: innerWidth / 2, y: innerHeight / 3, vx: (Math.random() - .5) * 14, vy: Math.random() * -12 - 2, c: cols[Math.random() * 5 | 0], s: Math.random() * 6 + 4 }));
    let t = 0;
    (function f() {
      x.clearRect(0, 0, c.width, c.height);
      P.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += .35; x.fillStyle = p.c; x.fillRect(p.x, p.y, p.s, p.s * .6); });
      if (++t < 120) requestAnimationFrame(f); else c.remove();
    })();
  }

  return { speak, fillMissingBn, toggleBn, quiz, learn, checkBn, checkEn };
})();
