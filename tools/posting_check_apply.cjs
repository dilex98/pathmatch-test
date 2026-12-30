/* posting_check_apply.cjs - puts Gemini's checks on the postings and reads their stored keywords again.
 * node tools/posting_check_apply.cjs ai-after [posting-check/checks.jsonl]   Can be run again as more checks arrive. */
const fs = require("fs"), path = require("path"), dir = path.resolve(process.argv[2] || "ai-after"), src = process.argv.slice(3).find((x) => !x.startsWith("--")) || "posting-check/checks.jsonl";
const M = require(path.join(dir, "matcher.js")), R = require(path.join(dir, "reader.js"));
const eng = M.engine(JSON.parse(fs.readFileSync(path.join(dir, "skills.json"), "utf8"))), strict = R.load(JSON.parse(fs.readFileSync(path.join(dir, "reader_strict.json"), "utf8")));
const fnv = (s, h) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const mh = (s) => { const t = String(s).replace(/\s+/g, " ").trim(); return fnv(t, 2166136261) + "." + fnv(t, 2166136261 ^ 0x5bd1e995); };
const READS = JSON.parse(fs.readFileSync(path.join(dir, "meaning", "posting_reads.json"), "utf8")).reads;
eng.setReader((s) => { const o = READS[mh(s)]; return o !== undefined ? o : strict.read(s).map((x) => x.n); });
const jp = path.join(dir, "jobs.json"), J = JSON.parse(fs.readFileSync(jp, "utf8")), T = {}, C = new Map();
for (const f of fs.readdirSync(path.join(dir, "d"))) Object.assign(T, JSON.parse(fs.readFileSync(path.join(dir, "d", f), "utf8")));
for (const l of fs.readFileSync(src, "utf8").trim().split("\n")) { const c = JSON.parse(l); for (const i of c.ids) C.set(i, c); }
/* a language must be proved by a language word ("French" was once "proved" by a job title written in French) */
const LANG = /^(French|English|Bilingual.*|Spanish|.*languages?.*)$/i, LWORD = /fran[cç]|french|anglais|english|biling|espagnol|spanish|lang/i, sound = ([n, , q]) => !LANG.test(n) || LWORD.test(q);
/* a field of study is scored under Education, not as a skill ("degree in business administration" was added as Business administration) */
const DEG = /\b(degree|bachelor'?s?|master'?s degree|diploma|dipl[oô]me|bacc(?:alaur[ée]at)?\b|licence en|DEC en|DEP en|university education|field of study)/i;
const lineOf = (t, q) => { const i = t.toLowerCase().indexOf(String(q).toLowerCase()); if (i < 0) return ""; const a = t.lastIndexOf("\n", i) + 1, b = t.indexOf("\n", i); return t.slice(a, b < 0 ? t.length : b); };
/* what the job title itself names is never removed ("Account Coordinator - SEM (Paid Search)" lost paid media) */
const inTitle = (title) => new Set(Object.keys(eng.find(title)));
/* Dec 30: additions were right in 32 of 45 hand-checked cases (15 of 25 the day before), below what the check itself reaches, so only the
   removals are used. "--add" puts them back. Office and Excel stay: Gemini removed them although the posting asks for them. */
const ADD = process.argv.includes("--add"), KEEP = new Set(["Microsoft Office", "Excel", "Advanced Excel"]);
let nDeg = 0, nTit = 0;
let n = 0, before = 0, after = 0, out = 0, inn = 0; const S = (kw) => kw.filter((x) => x[1] === "s").length;
for (const j of J.jobs) {
  const c = C.get(j.id), had = !!j.ck; delete j.ck;
  if (!T[j.id] || (!c && !had)) continue;
  let ck = null;
  if (c) {
    const tt = inTitle(j.title || ""), d = c.drop.filter((x) => !KEEP.has(x)).filter((x) => !tt.has(x) || (nTit++, false)), a = (ADD ? c.add : []).filter(sound).filter((x) => !DEG.test(lineOf(T[j.id], x[2])) || (nDeg++, false));
    if (d.length || a.length) ck = { d, a: a.map((x) => [x[0], x[2]]) };
  }
  if (ck) j.ck = ck;
  const old = new Set((j.kw || []).filter((x) => x[1] === "s").map((x) => x.slice(3))), p = eng.profile(j.title || "", T[j.id], 40, ck);
  before += old.size; after += S(p.kw); const now = new Set(p.kw.filter((x) => x[1] === "s").map((x) => x.slice(3)));
  for (const x of old) if (!now.has(x)) out++; for (const x of now) if (!old.has(x)) inn++;
  j.kw = p.kw; j.kt = p.kt; n++;
}
fs.writeFileSync(jp, JSON.stringify(J));
console.log(`${n} postings carry a check. Counted skills per posting ${(before / n).toFixed(1)} -> ${(after / n).toFixed(1)} (${out} out, ${inn} in).`);
console.log(`Left out: ${nTit} removals of a skill named in the job title, ${nDeg} additions that come from a degree line.`);
