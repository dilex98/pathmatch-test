/* negatives.test.js - D: the reader itself finds no skill in lines that show none, even without the page's filters.
 * Run: node tests/negatives.test.js [folder]   (default ai-after; reads its reader_strict.json and reader_bold.json)
 * The lines copy the shapes that fooled the reader on the sample CVs (Nov 29); none is taken from a CV.
 */
const fs = require("fs"), path = require("path");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const R = require(path.join(__dirname, "..", "tools", "reader.js"));
let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log("  ok   " + what); } else { fail++; console.log("  FAIL " + what + (got !== undefined ? "   got: " + JSON.stringify(got).slice(0, 300) : "")); } };
/* dates, places, employers and headings only. A job title next to a date ("Field Support  Sep 2020") holds real
   skill words, so the reader is not taught that it shows none; the page skips those lines (aiHeader, ai_regress P2). */
const LINES = [
  "February 2021-March 2024", "02/2022 - Present,    Pune, Maharashtra", "ÉCHANGE UNIVERSITAIRE EN ESPAGNE, VALENCE",
  "Jul 2019 – May 2020", "Feb 2017 – Dec 2019", "Northfield Plastics Inc., Laval, QC", "septembre 2019 – aujourd'hui", "Present",
  "March 2024-Present", "Gatineau, QC    02/2021 - 02/2024",
];
for (const f of ["reader_strict.json", "reader_bold.json"]) {
  const m = R.load(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  console.log(f + (m.cut ? " (cut " + m.cut + ")" : ""));
  for (const l of LINES) { const got = m.read(l).map((x) => x.n); ok(`nothing in “${l}”`, got.length === 0, got); }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
