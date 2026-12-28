/* posting_test_sample.cjs - 200 PUBLIC career-page postings for the "Gemini reads the whole posting" test (Dec 28).
 * No CV. No Adzuna / Jooble / other job boards (their terms are being checked): employer career pages only.
 * Lines holding an e-mail or a phone number, links, and lines naming a contact person are removed before anything is sent.
 * One posting per employer, 150 English and 50 French, spread over the site's job fields. Fixed order (hash), so it can be rebuilt.
 * Run: node tools/posting_test_sample.cjs ai-after posting-test/sample.jsonl
 */
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const dir = path.resolve(process.argv[2] || "ai-after"), out = process.argv[3] || "posting-test/sample.jsonl";
const JM = require(path.join(dir, "jobmeta.js"));
const CAREER = new Set(["Workable", "SmartRecruiters", "Greenhouse", "Lever", "Ashby", "Recruitee", "Workday", "BambooHR", "Teamtailor", "Personio"]);
const J = JSON.parse(fs.readFileSync(path.join(dir, "jobs.json"), "utf8")).jobs, T = {};
for (const f of fs.readdirSync(path.join(dir, "d"))) Object.assign(T, JSON.parse(fs.readFileSync(path.join(dir, "d", f), "utf8")));
const h = (s) => crypto.createHash("sha1").update("28dec" + s).digest("hex");
const BAD = /[^\s@]+@[^\s@]+\.[a-z]{2,}|(?:\+?1[-. ]?)?\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b|\b(?:contact(?:ez|er)?|recruiter|recruteu(?:r|se)|hiring manager|reach out to|personne[- ]ressource|t[ée]l(?:[ée]phone)?)\s*:/i;
function clean(t) {
  let cut = 0;
  const lines = String(t).replace(/<[^>]+>/g, " ").split(/\r?\n/).map((l) => l.replace(/https?:\/\/\S+|\bwww\.\S+/g, " ").replace(/[ \t]+/g, " ").trim()).filter(Boolean)
    .flatMap((l) => (l.length > 600 ? l.split(/(?<=[.!?;])\s+/) : [l])).filter((l) => { if (BAD.test(l)) { cut++; return false; } return true; });
  return { lines, cut };
}
const seen = new Set(), pool = { en: {}, fr: {} };
for (const j of J.slice().sort((a, b) => (h(a.id) < h(b.id) ? -1 : 1))) {
  const s = (j.sources || []).map((x) => x.src);
  if (!T[j.id] || !s.length || !s.every((x) => CAREER.has(x))) continue;
  const w = T[j.id].split(/\s+/).length; if (w < 150 || w > 1400) continue;
  const c = String(j.company || "").toLowerCase().trim(); if (!c || seen.has(c)) continue; seen.add(c);
  const lg = (T[j.id].match(/\b(les|des|vous|nous|une|dans|pour)\b/gi) || []).length > w * 0.04 ? "fr" : "en";
  const fd = JM.fieldOf ? (JM.fieldOf(j.title) || {}).id || String(JM.fieldOf(j.title)) : "x";
  (pool[lg][fd] = pool[lg][fd] || []).push(j);
}
const pick = (P, n) => { const o = [], k = Object.keys(P).sort(); while (o.length < n && k.some((f) => P[f].length)) for (const f of k) if (P[f].length && o.length < n) o.push([P[f].shift(), f]); return o; };
let cut = 0; const rows = [];
for (const [lg, n] of [["en", 150], ["fr", 50]]) for (const [j, f] of pick(pool[lg], n)) { const c = clean(T[j.id]); cut += c.cut; rows.push({ id: j.id, lg, field: f, title: j.title, lines: c.lines }); }
fs.writeFileSync(out, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
const F = {}; rows.forEach((r) => (F[r.field] = (F[r.field] || 0) + 1));
console.log(rows.length, "postings;", rows.filter((r) => r.lg === "fr").length, "French;", cut, "contact lines removed;", JSON.stringify(F));
const all = rows.flatMap((r) => r.lines); console.log("left with @ or phone:", all.filter((l) => /\S@\S|\d{3}[-. ]\d{3}[-. ]\d{4}/.test(l)).length, "| lines", all.length, "| words", all.join(" ").split(" ").length);
