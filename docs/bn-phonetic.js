/* Phonetic Bangla typing (Avro-style): type Bangla with English letters.
   bari -> বাড়ি, tumi -> তুমি, bangla -> বাংলা, shundor -> সুন্দর, kotha -> কথা
   Consonants typed back to back are joined (kt -> ক্ত, kr -> ক্র); type "o" between
   them to keep them apart (kolom -> কলম). Text that is already Bangla is left as it is. */
(function (root) {
  "use strict";
  const V = { // independent vowel, vowel sign (after a consonant)
    rri: ["ঋ", "ৃ"], OI: ["ঐ", "ৈ"], OU: ["ঔ", "ৌ"], oi: ["ঐ", "ৈ"], ou: ["ঔ", "ৌ"], ee: ["ঈ", "ী"], oo: ["উ", "ু"],
    a: ["আ", "া"], o: ["অ", ""], O: ["ও", "ো"], i: ["ই", "ি"], I: ["ঈ", "ী"], u: ["উ", "ু"], U: ["ঊ", "ূ"], e: ["এ", "ে"], E: ["এ", "ে"],
  };
  const C = {
    kh: "খ", gh: "ঘ", Ng: "ঙ", ch: "ছ", jh: "ঝ", NG: "ঞ", Th: "ঠ", Dh: "ঢ", th: "থ", dh: "ধ", ph: "ফ", bh: "ভ",
    sh: "শ", Sh: "ষ", Rh: "ঢ়", k: "ক", g: "গ", c: "চ", j: "জ", J: "জ", T: "ট", D: "ড", N: "ণ", t: "ত", d: "দ",
    n: "ন", p: "প", f: "ফ", b: "ব", v: "ভ", m: "ম", z: "য", r: "র", l: "ল", S: "ষ", s: "স", h: "হ", R: "ড়", q: "ক", x: "ক্স",
  };
  const SIGN = { ng: "ং", ":": "ঃ", "^": "ঁ" };
  const KEYS = [...Object.keys(V), ...Object.keys(C), ...Object.keys(SIGN), "y", "Z", "w"].sort((a, b) => b.length - a.length);
  const DIGITS = "০১২৩৪৫৬৭৮৯";

  function toBn(text) {
    let s = String(text || ""), out = "", prev = "start", i = 0;   // prev: start | cons | vowel | other
    while (i < s.length) {
      let k = KEYS.find(x => s.startsWith(x, i));
      if (!k && s[i] !== s[i].toLowerCase()) {                      // stray capital: read it as small
        s = s.slice(0, i) + s[i].toLowerCase() + s.slice(i + 1);
        k = KEYS.find(x => s.startsWith(x, i));
      }
      if (!k) {
        const ch = s[i++];
        out += /[0-9]/.test(ch) ? DIGITS[+ch] : ch;
        prev = /[\s,;.!?()"'-]/.test(ch) ? "start" : "other";
        continue;
      }
      i += k.length;
      if (V[k]) { out += prev === "cons" ? V[k][1] : V[k][0]; prev = "vowel"; }
      else if (C[k]) { if (prev === "cons") out += "্"; out += C[k]; prev = "cons"; }
      else if (SIGN[k]) { out += SIGN[k]; prev = "vowel"; }
      else if (k === "y") { if (prev === "cons") out += "্য"; else { out += "য়"; prev = "cons"; } }
      else if (k === "Z") { out += prev === "cons" ? "্য" : "য"; prev = "cons"; }
      else if (k === "w") { if (prev === "cons") out += "্ব"; else { out += "ও"; prev = "vowel"; } }
    }
    return out;
  }
  /* Loose form used only when grading an answer typed with English letters:
     letters that phonetic typing easily mixes up count as the same
     (র/ড়, শ/ষ/স, ন/ণ, ি/ী, ু/ূ, ত/ট, দ/ড, ক্ষ/ক্খ, য/জ, ং/ঙ …). */
  const LOOSE = [[/ড়|ড়|ঢ়|ঢ়/g, "র"], [/য়|য়/g, "য"], [/ৃ/g, "রি"], [/ঋ/g, "রি"], [/ক্ষ/g, "কখ"], [/[শষ]/g, "স"], [/ণ/g, "ন"], [/ী/g, "ি"], [/ূ/g, "ু"], [/ঈ/g, "ই"], [/ঊ/g, "উ"],
    [/ট/g, "ত"], [/ঠ/g, "থ"], [/ড/g, "দ"], [/ঢ/g, "ধ"], [/য়/g, "য"], [/য/g, "জ"], [/ঙ/g, "ং"], [/ৎ/g, "ত"], [/ঞ/g, "ন"],
    [/[্ঁ]/g, ""], [/ো$/g, ""], [/ো(?=[\s,])/g, ""]];
  function loose(s) {
    let t = String(s || "").normalize("NFC");
    for (const [re, to] of LOOSE) t = t.replace(re, to);
    return t;
  }
  toBn.loose = loose;
  root.bnPhonetic = toBn;
})(typeof window !== "undefined" ? window : globalThis);
