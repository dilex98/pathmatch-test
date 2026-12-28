/* years_build.cjs - works out again the level (lv) of every posting whose text we hold, with the years it asks for.
 * node tools/years_build.cjs ai-after   (after every refresh of jobs.json). Prints what changed. */
const fs = require("fs"), path = require("path"), dir = path.resolve(process.argv[2] || "ai-after"), JM = require(path.join(dir, "jobmeta.js"));
const jp = path.join(dir, "jobs.json"), J = JSON.parse(fs.readFileSync(jp, "utf8")), T = {}, c = {}; let n = 0, ch = 0;
for (const f of fs.readdirSync(path.join(dir, "d"))) Object.assign(T, JSON.parse(fs.readFileSync(path.join(dir, "d", f), "utf8")));
for (const j of J.jobs) { const t = T[j.id]; if (!t) continue; n++; const l = JM.jobLevel(j.title, t, j.type || ""), o = j.lv ? j.lv[0] : null;
  if (o !== l.lvl) { ch++; c[o + "->" + l.lvl] = (c[o + "->" + l.lvl] || 0) + 1; } j.lv = [l.lvl, l.why]; }
fs.writeFileSync(jp, JSON.stringify(J)); console.log(`${n} postings with text; level changed for ${ch}:`, JSON.stringify(c));
