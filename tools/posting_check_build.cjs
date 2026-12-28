/* posting_check_build.cjs - what the PathMatch AI inference agent finds in every employer career-page posting, for Gemini to check.
 * Exactly the preparation of the Dec 28 test (tools/posting_test_sample.cjs + posting_test_ours.cjs): public postings from employer career
 * pages only (no Adzuna, Jooble or other job boards), lines with an e-mail, a phone number or a contact person removed, links blanked. No CV.
 * Built on GitHub at each run; not kept in the repo. node tools/posting_check_build.cjs ai-after pool.jsonl [posting-check/first.json]
 * first.json: posting ids to read first. */
const fs = require("fs"), path = require("path"), crypto = require("crypto"), dir = path.resolve(process.argv[2] || "ai-after"), out = process.argv[3] || "pool.jsonl";
const M = require(path.join(dir, "matcher.js")), R = require(path.join(dir, "reader.js"));
const D = JSON.parse(fs.readFileSync(path.join(dir, "skills.json"))), eng = M.engine(D), strict = R.load(JSON.parse(fs.readFileSync(path.join(dir, "reader_strict.json"))));
const fnv = (s, h) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const mh = (s) => { const t = String(s).replace(/\s+/g, " ").trim(); return fnv(t, 2166136261) + "." + fnv(t, 2166136261 ^ 0x5bd1e995); };
const READS = JSON.parse(fs.readFileSync(path.join(dir, "meaning/posting_reads.json"))).reads;
eng.setReader((s) => { const o = READS[mh(s)]; return o !== undefined ? o : strict.read(s).map((x) => x.n); });
const NOT = new Set(["OaSIS abilities", "OaSIS work_activities", "OaSIS knowledge", "OaSIS personal_attributes"]), never = new Set([...(D.general || []), ...(D.soft || [])]);
const names = new Set(D.skills.filter((s) => !never.has(s.n) && !NOT.has(s.s)).map((s) => s.n));
const CAREER = new Set(["Workable", "SmartRecruiters", "Greenhouse", "Lever", "Ashby", "Recruitee", "Workday", "BambooHR", "Teamtailor", "Personio"]);
const BAD = /[^\s@]+@[^\s@]+\.[a-z]{2,}|(?:\+?1[-. ]?)?\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b|\b(?:contact(?:ez|er)?|recruiter|recruteu(?:r|se)|hiring manager|reach out to|personne[- ]ressource|t[ée]l(?:[ée]phone)?)\s*:/i;
const clean = (t) => String(t).replace(/<[^>]+>/g, " ").split(/\r?\n/).map((l) => l.replace(/https?:\/\/\S+|\bwww\.\S+/g, " ").replace(/[ \t]+/g, " ").trim()).filter(Boolean)
  .flatMap((l) => (l.length > 600 ? l.split(/(?<=[.!?;])\s+/) : [l])).filter((l) => !BAD.test(l));
const J = JSON.parse(fs.readFileSync(path.join(dir, "jobs.json"), "utf8")).jobs, T = {}, first = new Map();
for (const f of fs.readdirSync(path.join(dir, "d"))) Object.assign(T, JSON.parse(fs.readFileSync(path.join(dir, "d", f), "utf8")));
if (process.argv[4] && fs.existsSync(process.argv[4])) JSON.parse(fs.readFileSync(process.argv[4])).ids.forEach((x, i) => first.set(x, i));
const h = (s) => crypto.createHash("sha1").update("check" + s).digest("hex"), rows = [], seen = new Map();
for (const j of J) {
  const s = (j.sources || []).map((x) => x.src); if (!T[j.id] || !s.length || !s.every((x) => CAREER.has(x))) continue;
  const lines = clean(T[j.id]); let w = 0; const cut = []; for (const l of lines) { w += l.split(" ").length; if (w > 2500) break; cut.push(l); }
  if (w < 40) continue;
  const key = h(j.title + "\n" + cut.join("\n")).slice(0, 16);
  if (seen.has(key)) { seen.get(key).same.push(j.id); continue; }          /* the same ad in several cities is read once */
  const text = j.title + "\n" + cut.join("\n"), tl = j.title.length, job = eng.find(text), secs = eng.sections(text), sk = [];
  for (const n in job) { if (!names.has(n)) continue; const e = job[n], tag = e.first < tl ? "Title" : eng.tagOf(e, secs); if (tag === "About") continue;
    if (e.ai && !(e.first >= tl && ["Required", "Task", "Preferred"].includes(tag))) continue; sk.push({ n }); }
  const r = { id: j.id, key, same: [], title: j.title, lines: cut, skills: sk }; seen.set(key, r); rows.push(r);
}
const rank = (r) => Math.min(...[r.id, ...r.same].map((i) => (first.has(i) ? first.get(i) : 1e9)));
rows.sort((a, b) => rank(a) - rank(b) || (a.key < b.key ? -1 : 1));
fs.writeFileSync(out, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
console.log(`${rows.length} different postings to check (${rows.reduce((a, r) => a + r.same.length, 0)} repeats read once); ${rows.filter((r) => rank(r) < 1e9).length} first; ${(rows.reduce((a, r) => a + r.skills.length, 0) / rows.length).toFixed(1)} skills each`);
