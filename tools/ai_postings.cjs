/* ai_postings.cjs - B: the stored keywords of every posting, read again with the AI switched on (posting_ai.py).
 *
 * The page scores thousands of postings from their stored keywords (jobs.json, "kw"), without reading their text.
 * Those were made by the matcher alone. This runs the very same profile() with the strict AI reader plugged in, so
 * the stored keywords, the card and the table (which reads the text in the browser, with the same reader) agree.
 * Only postings whose full text we hold are read (d/*.json). Public posting text only; no CV is involved.
 *
 * Run: node tools/ai_postings.cjs ai-after
 */
const fs = require("fs"), path = require("path");
const dir = process.argv[2] || "ai-after";
const M = require(path.join(__dirname, "..", dir, "matcher.js"));
const R = require(path.join(__dirname, "..", dir, "reader.js"));
const eng = M.engine(JSON.parse(fs.readFileSync(path.join(dir, "skills.json"), "utf8")));
const strict = R.load(JSON.parse(fs.readFileSync(path.join(dir, "reader_strict.json"), "utf8")));
/* postings read by words AND meaning (Dec 5): the sentences whose result differs from the strict reader alone, by
   fingerprint (tools/meaning_postings.py -> <site>/meaning/posting_reads.json); the page uses the same list */
const fnv = (s, h) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const meanHash = (s) => { const t = String(s).replace(/\s+/g, " ").trim(); return fnv(t, 2166136261) + "." + fnv(t, 2166136261 ^ 0x5bd1e995); };
const PRF = path.join(dir, "meaning", "posting_reads.json");
const READS = fs.existsSync(PRF) ? JSON.parse(fs.readFileSync(PRF, "utf8")).reads : null;
let byMeaning = 0;
eng.setReader((s) => { const o = READS && READS[meanHash(s)]; if (o !== undefined) { byMeaning++; return o; } return strict.read(s).map((x) => x.n); });
if (READS) console.log(`postings read by words + meaning: ${Object.keys(READS).length} sentences differ from the word reader alone`);

const jp = path.join(dir, "jobs.json");
const J = JSON.parse(fs.readFileSync(jp, "utf8"));
const arr = J.jobs || J;
const TEXT = {};
for (const f of fs.readdirSync(path.join(dir, "d"))) Object.assign(TEXT, JSON.parse(fs.readFileSync(path.join(dir, "d", f), "utf8")));

const t0 = Date.now();
let n = 0, read = 0, withAi = 0, aiKw = 0, before = 0, after = 0;
const added = {};
for (const j of arr) {
  n++;
  const t = TEXT[j.id];
  if (!t) continue;
  read++;
  const old = new Set(j.kw || []);
  const kw = eng.profile(j.title || "", t, 40).kw;
  before += old.size; after += kw.length;
  j.kw = kw;
  if (read % 2000 === 0) console.log(`  ${read} postings read (${Math.round((Date.now() - t0) / 1000)} s)`);
}
/* the AI's share, measured once against the matcher alone on the same postings */
const eng0 = M.engine(JSON.parse(fs.readFileSync(path.join(dir, "skills.json"), "utf8")));
for (const j of arr) {
  const t = TEXT[j.id];
  if (!t) continue;
  const plain = new Set(eng0.profile(j.title || "", t, 40).kw.map((c) => c.slice(3)));
  const ai = j.kw.filter((c) => c[1] === "s" && !plain.has(c.slice(3)));
  if (ai.length) withAi++;
  aiKw += ai.length;
  for (const c of ai) added[c.slice(3)] = (added[c.slice(3)] || 0) + 1;
}
fs.writeFileSync(jp, JSON.stringify(J));
console.log(`${n} postings; ${read} read with their text in ${Math.round((Date.now() - t0) / 1000)} s.`);
if (READS) console.log(`sentences decided by words + meaning: ${byMeaning}`);
console.log(`keywords per posting: ${(before / read).toFixed(1)} before, ${(after / read).toFixed(1)} after.`);
console.log(`the AI added ${aiKw} skills to ${withAi} postings (${(aiKw / read).toFixed(2)} per posting).`);
console.log("most often added: " + Object.entries(added).sort((a, b) => b[1] - a[1]).slice(0, 25).map((x) => x[0] + " " + x[1]).join(" | "));
