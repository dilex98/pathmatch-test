/* build_targets.cjs - which posting sentences to label next (improvement #2: the AI finds too little).
 *
 * The AI learns a skill from sentences Gemini labelled with it. Many skills postings ask for often have few such
 * sentences (Dispatching: asked by 186 postings, 14 labelled sentences). This picks, from the sentence pool not yet
 * labelled, sentences likely to show those skills, so the next labelling round teaches exactly what is missing:
 *   targets: skills asked by >= 40 postings with < 60 agreed labels, not soft/general, not a language or school subject,
 *            and not a skill Gemini rarely confirms when offered (< 3% of >= 40 offers: it does not see it as a skill)
 *   per target: about 3 sentences per missing example (a third or so are confirmed), 30 to 150; half where the
 *            dictionary finds the skill, half where only our bold reader suspects it (p >= 0.35): those teach the AI
 *            what the dictionary misses. At most 3 per employer per skill. Skills interleaved, so a partial run still
 *            covers them all.
 * Public posting sentences only (the pool already drops e-mails, links and phone numbers). No CV is read.
 * Run: node tools/build_targets.cjs <pool.jsonl> <site> <targets.json> <out ids.json>
 */
const fs = require("fs"), path = require("path");
const [poolF, site, targF, outF] = process.argv.slice(2);
const ROOT = path.join(__dirname, "..");
const eng = require(path.resolve(site, "matcher.js")).engine(JSON.parse(fs.readFileSync(path.join(site, "skills.json"), "utf8")));
const R = require(path.resolve(site, "reader.js"));
const BM = JSON.parse(fs.readFileSync(path.join(site, "reader_bold.json"), "utf8"));
const bold = R.load(BM);
const NOT = /^(languages|other languages|language levels.*|english|french|economics|physics|mathematics|chemistry|biology)$/i;
const T = Object.entries(JSON.parse(fs.readFileSync(targF, "utf8"))).filter(([n]) => !NOT.test(n));
const tset = new Set(T.map(([n]) => n));
const done = new Set();
for (const f of ["labels", "labels-second", "labels-third"]) for (const l of fs.readFileSync(path.join(ROOT, f, "labels.jsonl"), "utf8").split("\n")) if (l.trim()) done.add(JSON.parse(l).id);
const byDict = new Map(), byReader = new Map();
let n = 0;
for (const l of fs.readFileSync(poolF, "utf8").split("\n")) {
  if (!l.trim()) continue;
  const x = JSON.parse(l);
  if (done.has(x.id)) continue;
  n++;
  const d = new Set(Object.keys(eng.find(x.text, false)).filter((k) => tset.has(k)));
  for (const k of d) { if (!byDict.has(k)) byDict.set(k, []); byDict.get(k).push(x); }
  for (const s of bold.scores(x.text)) if (s.p >= 0.35 && tset.has(s.n) && !d.has(s.n)) { if (!byReader.has(s.n)) byReader.set(s.n, []); byReader.get(s.n).push(x); }
}
/* a fixed order, so the pick is the same every time */
const key = (x) => require("crypto").createHash("sha1").update("t7" + x.id).digest("hex");
const pick = (arr, k, skill) => { const per = new Map(), out = []; for (const x of (arr || []).slice().sort((a, b) => (key(a) < key(b) ? -1 : 1))) { const e = per.get(x.emp) || 0; if (e >= 3) continue; per.set(x.emp, e + 1); out.push(x); if (out.length >= k) break; } return out; };
const lists = [], report = [], hints = {};
for (const [name, t] of T) {
  const want = Math.max(30, Math.min(150, (60 - t.have) * 3));
  const r = pick(byReader.get(name), Math.ceil(want / 2), name);
  const d = pick(byDict.get(name), want - r.length, name);
  for (const x of r) (hints[x.id] = hints[x.id] || []).push(name);   // offered to Gemini even if its shortlist misses it
  lists.push([...r, ...d].sort((a, b) => (key(a) < key(b) ? -1 : 1)));
  report.push([name, t.demand, t.have, d.length, r.length]);
}
const ids = [], seen = new Set();
for (let i = 0; lists.some((L) => i < L.length); i++) for (const L of lists) if (i < L.length && !seen.has(L[i].id)) { seen.add(L[i].id); ids.push(L[i].id); }
fs.writeFileSync(outF, JSON.stringify({ _: "Sentence ids for the targeted labelling round (tools/build_targets.cjs, Dec 4). Public posting sentences; ids from tools/build_pool.cjs on gaps-after.", targets: report.map(([n, dem, have, d, r]) => ({ skill: n, demand: dem, have, dict: d, reader: r })), ids, hints }, null, 0));
console.log(`unlabelled sentences read: ${n}; targets: ${T.length}; sentences picked: ${ids.length}`);
const thin = report.filter(([, , , d, r]) => d + r < 30);
console.log(`targets with fewer than 30 sentences available: ${thin.length}: ` + thin.map(([n, , , d, r]) => `${n} ${d + r}`).join(", "));
