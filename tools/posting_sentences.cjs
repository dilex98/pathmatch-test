/* posting_sentences.cjs - every sentence the postings reader hands to the AI (posting_ai.py: requirements and tasks,
 * not benefits or how to apply), with the fingerprint the page and tools/ai_postings.cjs look it up by.
 * Feeds tools/meaning_postings.py (the meaning model reads them on GitHub). Public posting text only.
 * Run: node tools/posting_sentences.cjs ai-after out.jsonl
 */
const fs = require("fs"), path = require("path");
const dir = process.argv[2] || "ai-after", outF = process.argv[3] || "posting_sentences.jsonl";
const M = require(path.resolve(dir, "matcher.js"));
const eng = M.engine(JSON.parse(fs.readFileSync(path.join(dir, "skills.json"), "utf8")));
/* the same fingerprint as meanHash() in the page (tools/meaning_block.js): two FNV-1a passes on the trimmed sentence */
function fnv(s, h) { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
const meanHash = (s) => { const t = String(s).replace(/\s+/g, " ").trim(); return fnv(t, 2166136261) + "." + fnv(t, 2166136261 ^ 0x5bd1e995); };
const seen = new Map();
eng.setReader((s) => { const h = meanHash(s); if (!seen.has(h)) seen.set(h, String(s).replace(/\s+/g, " ").trim()); return []; });
const J = JSON.parse(fs.readFileSync(path.join(dir, "jobs.json"), "utf8"));
const TEXT = {};
for (const f of fs.readdirSync(path.join(dir, "d"))) Object.assign(TEXT, JSON.parse(fs.readFileSync(path.join(dir, "d", f), "utf8")));
let n = 0;
for (const j of J.jobs || J) { const t = TEXT[j.id]; if (!t) continue; n++; eng.profile(j.title || "", t, 40); }
fs.writeFileSync(outF, [...seen].map(([h, s]) => JSON.stringify({ h, s })).join("\n") + "\n");
console.log(`${n} postings; ${seen.size} different sentences handed to the AI -> ${outF}`);
