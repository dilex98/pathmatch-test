/* posting_test_ours.cjs - what the PathMatch AI inference agent reads today in the same 200 postings, with its evidence.
 * Same text as sent to Gemini; same skill names allowed; only what the score counts (not the company part). */
const fs = require("fs"), path = require("path"), dir = path.resolve("ai-after");
const M = require(path.join(dir, "matcher.js")), R = require(path.join(dir, "reader.js")), S = require(path.join(dir, "study.js")), JM = require(path.join(dir, "jobmeta.js"));
const D = JSON.parse(fs.readFileSync(path.join(dir, "skills.json"))), eng = M.engine(D), strict = R.load(JSON.parse(fs.readFileSync(path.join(dir, "reader_strict.json"))));
const fnv = (s, h) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const mh = (s) => { const t = String(s).replace(/\s+/g, " ").trim(); return fnv(t, 2166136261) + "." + fnv(t, 2166136261 ^ 0x5bd1e995); };
const READS = JSON.parse(fs.readFileSync(path.join(dir, "meaning/posting_reads.json"))).reads;
eng.setReader((s) => { const o = READS[mh(s)]; return o !== undefined ? o : strict.read(s).map((x) => x.n); });
const NOT = new Set(["OaSIS abilities", "OaSIS work_activities", "OaSIS knowledge", "OaSIS personal_attributes"]), never = new Set([...(D.general || []), ...(D.soft || [])]);
const names = new Set(D.skills.filter((s) => !never.has(s.n) && !NOT.has(s.s)).map((s) => s.n));
const o = [];
for (const r of fs.readFileSync("posting-test/sample.jsonl", "utf8").trim().split("\n").map(JSON.parse)) {
  const text = r.title + "\n" + r.lines.join("\n"), tl = r.title.length, job = eng.find(text), secs = eng.sections(text);
  const at = (p) => { let c = tl + 1; if (p < c) return -1; for (let i = 0; i < r.lines.length; i++) { if (p <= c + r.lines[i].length) return i; c += r.lines[i].length + 1; } return r.lines.length - 1; };
  const sk = [];
  for (const n in job) { if (!names.has(n)) continue; const e = job[n], tag = e.first < tl ? "Title" : eng.tagOf(e, secs); if (tag === "About") continue;
    if (e.ai && !(e.first >= tl && ["Required", "Task", "Preferred"].includes(tag))) continue;
    const [a, b] = e.spans[0]; sk.push({ n, line: at(a), quote: text.slice(a, b).slice(0, 90), level: tag, ai: !!e.ai }); }
  const st = S.readPosting(r.title, r.lines.join("\n"));
  o.push({ id: r.id, skills: sk, edu: st.level, fields: st.subjects, lic: JM.mustHaves(r.lines.join("\n")), years: JM.yearsAsked ? JM.yearsAsked(r.lines.join("\n")) : null });
}
fs.writeFileSync("posting-test/ours.jsonl", o.map((x) => JSON.stringify(x)).join("\n") + "\n");
console.log(o.length, "postings,", (o.reduce((a, x) => a + x.skills.length, 0) / o.length).toFixed(1), "skills each;", o.filter((x) => !x.skills.length).length, "with none");
