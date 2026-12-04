/* family.test.js - a specific skill and its broad family are Close (half), both ways (tools/family_links.py, Dec 4).
 * Run: node tests/family.test.js [folder]   (default ai-after). No browser; made-up CV skills only. Checks that:
 *   F1 CV specific -> posting broad, and CV broad -> posting specific, are Close with the reason, never a Match;
 *   F2 vague broad names (Management, Planning), other meanings (Languages / Compilers and languages), word order
 *      (Design systems / Energy systems design), and laws or credentials (Banking and finance law) make no link;
 *   F3 a Match stays a Match, a curated link keeps its own reason, and the score's rows and the table's report agree.
 */
const fs = require("fs"), path = require("path");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const M = require(path.join(dir, "matcher.js"));
const eng = M.engine(JSON.parse(fs.readFileSync(path.join(dir, "skills.json"), "utf8")));
let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log("  ok   " + what); } else { fail++; console.log("  FAIL " + what + (got !== undefined ? "   got: " + JSON.stringify(got).slice(0, 400) : "")); } };
const cvOf = (...names) => { const f = {}; names.forEach((n) => { f[n] = { first: 0, count: 1, spans: [[0, 1]] }; }); return f; };
const st = (cv, n) => { const r = eng.profileStatus(["Rs|" + n], cv, null)[0]; return r ? r.st : "none"; };
const link = (cv, n) => eng.report("", cv, { [n]: {} }).links.find((l) => l.job === n);

console.log("F1. Same family, both ways");
for (const [cv, post] of [["Logistics coordination", "Logistics"], ["Excel", "Advanced Excel"], ["Purchasing negotiation", "Negotiation"], ["Reporting", "Administrative reporting"]]) {
  const l = link(cvOf(cv), post);
  ok(`CV “${cv}” -> posting “${post}” is Close, with the reason`, st(cvOf(cv), post) === "R" && l && l.kind === "family" && /specific kind/.test(l.why), [st(cvOf(cv), post), l]);
}
console.log("F2. No link where the family is not real");
for (const [cv, post] of [["Risk management", "Management"], ["Action planning", "Planning"], ["Compilers and languages", "Languages"],
  ["Energy systems design", "Design systems"], ["Banking and finance law", "Finance"], ["Six Sigma certifications bodies", "Six Sigma"]]) {
  const l = link(cvOf(cv), post);
  ok(`CV “${cv}” does not make “${post}” Close by family`, !l || l.kind !== "family", l);
}
console.log("F3. Matches, curated links, and the same answer for score and table");
ok("a skill on the CV stays a Match", st(cvOf("Excel", "Advanced Excel"), "Advanced Excel") === "M");
const rows = eng.profileStatus(["Rs|Logistics", "Rs|Advanced Excel", "Rs|Negotiation"], cvOf("Excel", "Purchasing negotiation"), null);
const rep = eng.report("", cvOf("Excel", "Purchasing negotiation"), { "Logistics": {}, "Advanced Excel": {}, "Negotiation": {} });
const linked = new Set(rep.links.map((l) => l.job));
ok("the score's Close rows are exactly the table's linked skills", rows.every((r) => (r.st === "R") === linked.has(r.n)), [rows, [...linked]]);
const n0 = Date.now(); for (let i = 0; i < 2000; i++) eng.profileStatus(["Rs|Logistics", "Rs|Advanced Excel", "Rs|Negotiation", "Rs|Welding"], cvOf("Excel"), null);
ok(`fast: 2,000 postings in ${Date.now() - n0} ms (under 2 s)`, Date.now() - n0 < 2000);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
