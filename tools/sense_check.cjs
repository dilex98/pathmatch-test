/* sense_check.cjs - finds dictionary words that trigger the wrong skill (word-sense errors such as "dams" in a dental
 * posting read as Heavy civil construction). Improvement #2, the posting side.
 * On the 40,000 public posting sentences Gemini labelled (2 of 3 votes), the dictionary is run again and, for each
 * word that triggered a skill, we count how often Gemini agreed the sentence is about that skill. A word with many
 * triggers and little agreement mostly reads the wrong sense. Only sentences where Gemini was offered that skill count.
 * Run: node tools/sense_check.cjs ai-after [out.json]
 */
const fs = require("fs"), path = require("path");
const site = path.join(__dirname, "..", process.argv[2] || "ai-after");
const Matcher = require(path.join(site, "matcher.js"));
const dict = JSON.parse(fs.readFileSync(path.join(site, "skills.json"), "utf8"));
const eng = Matcher.engine(dict);
const ROOT = path.join(__dirname, "..");
const files = ["labels/labels.jsonl", "labels-second/labels.jsonl", "labels-third/labels.jsonl"];
const V = files.map((f) => { const m = new Map(); for (const l of fs.readFileSync(path.join(ROOT, f), "utf8").split("\n")) if (l.trim()) { const r = JSON.parse(l); m.set(r.id, r); } return m; });
const fold = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const stat = new Map();   // "skill|word" -> [fires, agreed, examples]
let n = 0;
for (const [id, r0] of V[0]) {
  const runs = V.map((m) => m.get(id)).filter(Boolean);
  if (runs.length < 2) continue;
  const votes = new Map();
  for (const r of runs) for (const s of new Set((r.skills || []).map((x) => x.n))) votes.set(s, (votes.get(s) || 0) + 1);
  const yes = new Set([...votes].filter(([, v]) => v >= 2).map(([k]) => k));
  n++;
  const found = eng.find(r0.text, false);
  const offered = new Set(runs.flatMap((r) => r.cands || []));
  for (const name in found) {
    if (!offered.has(name)) continue;   // Gemini could not choose a skill it was not offered
    const words = new Set(found[name].spans.map(([a, b]) => fold(r0.text.slice(a, b))));
    for (const w of words) {
      const k = name + "|" + w;
      let s = stat.get(k); if (!s) stat.set(k, (s = [0, 0, []]));
      s[0]++; if (yes.has(name)) s[1]++; else if (s[2].length < 3) s[2].push(r0.text.slice(0, 140));
    }
  }
}
const rows = [...stat].map(([k, [f, a, ex]]) => { const [skill, word] = k.split("|"); return { skill, word, fires: f, agree: Math.round(a / f * 100) / 100, ex }; });
const bad = rows.filter((r) => r.fires >= 6 && r.agree <= 0.2).sort((a, b) => b.fires - a.fires);
const tot = rows.reduce((a, r) => a + r.fires, 0), totA = rows.reduce((a, r) => a + r.fires * r.agree, 0);
console.log(`sentences with 2+ votes: ${n}; dictionary triggers: ${tot}; Gemini agreed with ${Math.round(totA / tot * 100)}%`);
console.log(`words with >=6 triggers and <=20% agreement: ${bad.length} (${bad.reduce((a, r) => a + r.fires, 0)} triggers)`);
for (const r of bad.slice(0, 45)) console.log(`${String(r.fires).padStart(4)} ${String(Math.round(r.agree * 100)).padStart(3)}%  ${r.word}  ->  ${r.skill}   e.g. ${r.ex[0] ? r.ex[0].slice(0, 90) : ""}`);
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(rows.filter((r) => r.fires >= 3), null, 0));
/* the guard list (tools/sense_guard.json): >= 6 triggers and <= 10% agreement. On these sentences that drops 10.5% of
   the dictionary's triggers and keeps 99.4% of the ones Gemini agreed with (Dec 4). */
const guard = bad.filter((r) => r.agree <= 0.1).map((r) => ({ skill: r.skill, word: r.word, fires: r.fires, agree: r.agree, from: "gemini", e: (r.ex[0] || "").slice(0, 120) }));
fs.writeFileSync(path.join(__dirname, "sense_guard_gemini.json"), JSON.stringify(guard, null, 0).replace(/\},\{/g, "},\n{"));
console.log(`guard list: ${guard.length} pairs -> tools/sense_guard_gemini.json`);
fs.writeFileSync(path.join(__dirname, "sense_seen_gemini.json"), JSON.stringify(rows.filter((r) => r.fires >= 3).map(({ skill, word, fires, agree }) => ({ skill, word, fires, agree }))));
