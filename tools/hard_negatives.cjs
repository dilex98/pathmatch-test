/* hard_negatives.cjs - D: lines that show NO skill, in the shapes that fooled the reader on real CVs (Nov 29).
 *
 * "February 2021-March 2024" was read as Market research ("mar" looks like "marketing"), "March 2024-Present" as
 * Executive presentations, "ÉCHANGE UNIVERSITAIRE" as Change management. The site now skips such lines (aiHeader),
 * and the reader is also taught that they hold no skill, so a line that slips through finds nothing either.
 * Made from public data only: employer names and places of the frozen postings, dates, and CV headings. Job titles
 * are left out on purpose: they hold real skill words ("Supply Chain Coordinator").
 *
 * Run: node tools/hard_negatives.cjs gaps-after hard_negatives/lines.jsonl
 */
const fs = require("fs"), path = require("path");
const [site, out] = process.argv.slice(2);
const jobs = JSON.parse(fs.readFileSync(path.join(site, "jobs.json"), "utf8")).jobs;
const dict = JSON.parse(fs.readFileSync(path.join(site, "skills.json"), "utf8"));
const eng = require(path.resolve(site, "matcher.js")).engine(dict);
/* a heading that names a skill ("PROJECT MANAGEMENT") is not a no-skill line: left out */
const heads = (dict.cv_headings || []).filter((h) => !Object.keys(eng.find(h)).length);
/* mulberry32: a small 32-bit generator, the same lines every run (a plain multiply overflows JavaScript numbers) */
let seed = 20261129;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const EN3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Sept", "Oct", "Nov", "Dec"];
const FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const NOW = ["Present", "present", "Current", "Now", "Today", "aujourd'hui", "Présent", "en cours"];
const DASH = [" - ", " – ", "-", " — ", " to ", " à "];
const PROV = ["QC", "ON", "BC", "AB", "MB", "NS", "Quebec", "Ontario", "Québec", "Canada", "Uttar Pradesh", "France", "Germany"];
const yr = () => String(2008 + Math.floor(rnd() * 19));
const date = () => {
  const k = rnd();
  if (k < 0.35) return pick(EN) + " " + yr();
  if (k < 0.55) return pick(EN3) + ". " + yr();
  if (k < 0.7) return pick(FR) + " " + yr();
  if (k < 0.85) return String(1 + Math.floor(rnd() * 12)).padStart(2, "0") + "/" + yr();
  return yr();
};
const range = () => date() + pick(DASH) + (rnd() < 0.4 ? pick(NOW) : date());
const companies = [...new Set(jobs.map((j) => (j.company || "").trim()).filter((c) => c && c.length < 50 && !/@|http/.test(c)))];
const places = [...new Set(jobs.map((j) => (j.loc || "").split(/[,|-]/)[0].trim()).filter((c) => c && c.length < 30))];
const gap = () => pick(["  ", "    ", " | ", ", ", " · "]);
const shapes = [
  () => pick(companies) + ", " + pick(places) + ", " + pick(PROV),
  () => pick(companies) + gap() + range(),
  () => range(),
  () => range() + "," + gap() + pick(places) + ", " + pick(PROV),
  () => pick(places) + ", " + pick(PROV) + gap() + range(),
  () => pick(heads).toUpperCase(),
  () => pick(heads).toUpperCase() + " EN " + pick(["ALLEMAGNE", "FRANCE", "ESPAGNE", "ITALIE"]) + ", " + pick(places).toUpperCase(),
  () => yr() + pick(DASH) + yr(),
  /* a date word alone on its line ("Present" was read as Executive presentations by the 40,000-sentence bold reader) */
  () => pick(NOW),
  () => pick(NOW).toUpperCase(),
  () => pick(["to", "-", "–", "until", "à"]) + " " + pick(NOW),
  /* a student exchange heading: "échange" holds "change" (CV 1: read as Change management) */
  () => pick(["ÉCHANGE UNIVERSITAIRE", "Échange universitaire", "ÉCHANGE ÉTUDIANT", "Séjour d'échange", "STUDENT EXCHANGE", "Exchange semester", "Semestre d'échange"]) +
    pick([" EN ", " in ", ", ", " – "]) + pick(["ALLEMAGNE", "Allemagne", "Germany", "FRANCE", "Espagne", "Japan", "Belgique"]) + (rnd() < 0.6 ? ", " + pick(places) : ""),
];
const seen = new Set(), lines = [];
for (let tries = 0; lines.length < 6000 && tries < 200000; tries++) {
  const t = pick(shapes)().replace(/\s+$/, "");
  if (seen.has(t)) continue;
  seen.add(t);
  /* an employer called "Superior Property Management" holds a skill name: never taught as "no skill" */
  if (Object.keys(eng.find(t)).length) continue;
  lines.push(JSON.stringify({ text: t, skills: [] }));
}
/* a date word alone, in every form, several times each: one example among 76,000 teaches nothing */
for (const w of NOW) for (const f of [w, w.toUpperCase(), w + ".", "(" + w + ")", "- " + w, "– " + w])
  for (let i = 0; i < 6; i++) lines.push(JSON.stringify({ text: f, skills: [] }));
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join("\n") + "\n");
console.log(lines.length + " no-skill lines written to " + out + "; e.g.:\n  " + lines.slice(0, 8).map((l) => JSON.parse(l).text).join("\n  "));
