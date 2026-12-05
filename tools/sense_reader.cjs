/* sense_reader.cjs - the same check as sense_check.cjs, on ALL the posting text we hold, with our own AI reader as the
 * judge instead of Gemini. Gemini labelled 40,000 sentences, too few to judge rare words ("dams" in dental postings read
 * as Heavy civil construction). The bold reader was taught by those labels and can read every sentence. A word that
 * triggers a skill in many sentences where the reader sees no sign of that skill (p < 0.2) mostly reads the wrong sense.
 * Only skills the bold reader knows are judged. The reader is weaker than Gemini, so the bar is higher: >= 15 sentences
 * from >= 4 employers, and the reader agrees in <= 5%.
 * Run: node tools/sense_reader.cjs ai-after
 */
const fs = require("fs"), path = require("path");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const M = require(path.join(dir, "matcher.js")), R = require(path.join(dir, "reader.js"));
const eng = M.engine(JSON.parse(fs.readFileSync(path.join(dir, "skills.json"), "utf8")));
const BM = JSON.parse(fs.readFileSync(path.join(dir, "reader_bold.json"), "utf8"));
const bold = R.load(BM);
const known = new Set(BM.skills.map((s) => s.n));
const J = JSON.parse(fs.readFileSync(path.join(dir, "jobs.json"), "utf8")).jobs;
const co = new Map(J.map((j) => [j.id, (j.company || j.id).toLowerCase()]));
const TEXT = {};
for (const f of fs.readdirSync(path.join(dir, "d"))) Object.assign(TEXT, JSON.parse(fs.readFileSync(path.join(dir, "d", f), "utf8")));
const fold = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const stat = new Map(), seen = new Set();
let lines = 0;
for (const id in TEXT) {
  const t = typeof TEXT[id] === "string" ? TEXT[id] : (TEXT[id].d || TEXT[id].text || "");
  for (const raw of String(t).split(/\n|(?<=[.;!?])\s+(?=[A-ZÀ-Þ])/)) {
    const line = raw.trim();
    if (line.length < 15 || line.length > 400) continue;
    const key = fold(line); if (seen.has(key)) continue; seen.add(key);   // a repeated sentence once
    const found = eng.find(line, false);
    const names = Object.keys(found).filter((n) => known.has(n));
    if (!names.length) continue;
    lines++;
    const p = new Map(bold.scores(line).map((x) => [x.n, x.p]));
    for (const name of names) for (const w of new Set(found[name].spans.map(([a, b]) => fold(line.slice(a, b))))) {
      const k = name + "|" + w;
      let s = stat.get(k); if (!s) stat.set(k, (s = { f: 0, a: 0, co: new Set(), ex: [] }));
      s.f++; s.co.add(co.get(id)); if ((p.get(name) || 0) >= 0.2) s.a++; else if (s.ex.length < 2) s.ex.push(line.slice(0, 120));
    }
  }
}
const rows = [...stat].map(([k, s]) => { const [skill, word] = k.split("|"); return { skill, word, fires: s.f, employers: s.co.size, agree: Math.round(s.a / s.f * 100) / 100, e: s.ex[0] || "" }; });
const guard = rows.filter((r) => r.fires >= 15 && r.employers >= 4 && r.agree <= 0.05).sort((a, b) => b.fires - a.fires).map((r) => ({ ...r, from: "reader" }));
console.log(`sentences read: ${lines}; trigger words judged: ${rows.length}; guard: ${guard.length} pairs`);
for (const r of guard.slice(0, 40)) console.log(`${String(r.fires).padStart(5)} ${String(r.employers).padStart(4)}co ${String(Math.round(r.agree * 100)).padStart(3)}%  ${r.word} -> ${r.skill}   e.g. ${r.e.slice(0, 80)}`);
fs.writeFileSync(path.join(__dirname, "sense_guard_reader.json"), JSON.stringify(guard, null, 0).replace(/\},\{/g, "},\n{"));
