/* implied_eval.cjs - how good are title-implied skills? Learns from 80% of the EMPLOYERS and checks postings of the
 * other 20% (split by employer, so a repeated ad cannot check itself). For each held-out posting, its own title is
 * looked up: precision = suggested skills the posting really asks; coverage = postings that get a suggestion.
 * Run: node tools/implied_eval.cjs ai-after */
const fs = require("fs"), path = require("path"), I = require("./implied.js");
const site = process.argv[2] || "ai-after";
const jobs = JSON.parse(fs.readFileSync(path.join(__dirname, "..", site, "jobs.json"), "utf8")).jobs;
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const cos = [...new Set(jobs.map((j) => (j.company || j.id).toLowerCase()))];
const test = new Set(cos.filter(() => rnd() < 0.2));
const tr = jobs.filter((j) => !test.has((j.company || j.id).toLowerCase())), te = jobs.filter((j) => test.has((j.company || j.id).toLowerCase()));
const ix = I.index(tr);
let tp = 0, fp = 0, cov = 0, n = 0, asked = 0; const seen = new Set(), bad = new Map(), byShare = [[0, 0], [0, 0], [0, 0]];
for (const j of te) {
  const real = new Set((j.kw || []).filter((k) => /^[RKP]s\|/.test(k)).map((k) => k.slice(3)));
  if (!real.size) continue;
  const key = (j.company + "|" + j.title).toLowerCase(); if (seen.has(key)) continue; seen.add(key);   // a repeated ad once
  n++;
  const s = I.suggest(ix, j.title); if (!s) continue;
  cov++; asked += real.size;
  for (const x of s.skills) {
    const hit = real.has(x.n); hit ? tp++ : fp++;
    const b = x.share >= 0.7 ? 2 : x.share >= 0.55 ? 1 : 0; byShare[b][hit ? 0 : 1]++;
    if (!hit) bad.set(x.n, (bad.get(x.n) || 0) + 1);
  }
}
console.log(`held-out postings ${n} (employers not seen in training); with a suggestion ${cov} (${Math.round(cov / n * 100)}%)`);
console.log(`precision ${Math.round(tp / (tp + fp) * 100)}%  (${tp} of ${tp + fp} suggested skills were asked by the posting)`);
console.log("by share: <55% " + byShare[0].join("/") + "  55-70% " + byShare[1].join("/") + "  >=70% " + byShare[2].join("/") + "  (right/wrong)");
console.log("most often wrong:", [...bad].sort((a, b) => b[1] - a[1]).slice(0, 10).map((x) => x.join(" ")).join(" · "));
const all = I.index(jobs);
for (const t of process.argv.slice(3)) { const s = I.suggest(all, t); console.log(t, "->", s ? s.title + " (" + s.companies + " employers): " + s.skills.map((x) => x.n + " " + Math.round(x.share * 100) + "%").join(", ") : "none"); }
