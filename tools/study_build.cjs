/* study_build.cjs - writes what each posting asks people to have studied. Run after every refresh of jobs.json:
 *   node tools/study_build.cjs ai-after
 * 1. jobs.json: ea (level asked, 2 to 6), es (fields named), mh (licences called mandatory), read from the posting texts in d/.
 *    These were lost when the list was refreshed (Dec), so education and mandatory licences were never scored for the
 *    career-page postings. The keywords (kw) are left alone.
 * 2. study_noc.js: the fields the official NOC text names, per occupation, for the Job Bank postings.
 */
const fs = require("fs"), path = require("path");
const dir = path.resolve(process.argv[2] || "ai-after");
const Study = require("./study.js"), JM = require(path.join(dir, "jobmeta.js"));
const jp = path.join(dir, "jobs.json"), J = JSON.parse(fs.readFileSync(jp, "utf8")), arr = J.jobs || J;
const T = {}; for (const f of fs.readdirSync(path.join(dir, "d"))) Object.assign(T, JSON.parse(fs.readFileSync(path.join(dir, "d", f), "utf8")));
let text = 0, ea = 0, es = 0, mh = 0;
for (const j of arr) {
  delete j.ea; delete j.es; delete j.mh;
  const t = T[j.id]; if (!t) continue; text++;
  const r = Study.readPosting(j.title, t);
  if (r.level) { j.ea = r.level; if (r.level > 2) { ea++; if (r.subjects.length) { j.es = r.subjects; es++; } } }
  const m = JM.mustHaves(t); if (m.length) { j.mh = m; mh++; }
}
fs.writeFileSync(jp, JSON.stringify(J));
const P = JSON.parse(fs.readFileSync(path.join(dir, "noc", "noc_library.lite.json"), "utf8")).profiles, N = {};
for (const k in P) { const e = P[k].requirements.education; if (!e || e.level < 3) continue; const c = k.slice(0, 5); (N[c] = N[c] || new Set()); Study.subjects(e.source_en).forEach((i) => N[c].add(i)); }
const out = {}; for (const c of Object.keys(N).sort()) out[c] = [...N[c]].join(",");
fs.writeFileSync(path.join(dir, "study_noc.js"), "/* made by tools/study_build.cjs from the NOC library (ESDC, Open Government Licence - Canada): fields of study named per occupation */\nvar STUDY_NOC=" + JSON.stringify(out) + ";\nif(typeof module===\"object\"&&module.exports)module.exports=STUDY_NOC;\n");
console.log(`${arr.length} postings, ${text} with text: ${ea} ask for college or more, ${es} name a field, ${mh} a mandatory licence. ${Object.keys(out).length} occupations, ${Object.values(out).filter(Boolean).length} with a field.`);
