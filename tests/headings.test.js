/* headings.test.js - "ll bring" (Dec 4) must stay fixed. Run: node tests/headings.test.js [folder]   (default ai-after)
 * No browser; public posting text only. Checks that:
 *   H1 the end of a contraction ("ll", "re", "ve", "s", "t", "d", "m" after an apostrophe) is never part of a phrase,
 *      in the made-up headings below and in every stored keyword of every posting;
 *   H2 "What you'll bring" and its cousins make the lines under them Required; "What you'll do" makes them Task;
 *      "What You Will Bring" is no longer Task;
 *   H3 a possessive still keeps its word ("the customer's needs" -> "customer").
 * The card side (title words never shown as Gaps) is checked in tests/ai_regress.test.js P8.
 */
const fs = require("fs"), path = require("path");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const M = require(path.join(dir, "matcher.js"));
const eng = M.engine(JSON.parse(fs.readFileSync(path.join(dir, "skills.json"), "utf8")));
let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log("  ok   " + what); } else { fail++; console.log("  FAIL " + what + (got !== undefined ? "   got: " + JSON.stringify(got).slice(0, 400) : "")); } };
const TAIL = /^(ll|re|ve|s|t|d|m)\s|\s(ll|re|ve)$/i;   /* at the start or the end of a phrase, as in "ll bring" (a French "d information" inside a title is right) */
const tagUnder = (heading) => {
  const body = heading + "\nStrong experience in partner operations and vendor onboarding is needed.";
  return [...new Set(eng.profile("Specialist", body, 40).kw.filter((c) => /partner operations/i.test(c.slice(3))).map((c) => c[0]))].join("");
};

console.log("H1. No contraction ends in a phrase");
for (const h of ["What you’ll bring", "What you'll need", "You’re great at this", "We’ve built a team", "Here’s what you’ll do", "You don’t need a degree"]) {
  const terms = eng.profile("Specialist", h + "\nPartner operations.", 40).kw.filter((c) => c[1] === "t").map((c) => c.slice(3));
  ok(`nothing like “ll bring” from “${h}”`, !terms.some((t) => TAIL.test(t)), terms);
}
const J = JSON.parse(fs.readFileSync(path.join(dir, "jobs.json"), "utf8")).jobs;
const bad = [];
for (const j of J) for (const c of j.kw || []) if (c[1] === "t" && eng.usefulKw(c) && TAIL.test(c.slice(3))) bad.push(c.slice(3));
ok(`no keyword the page uses, of the ${J.length} postings, holds a contraction ending (old stored ones are filtered)`, bad.length === 0, [...new Set(bad)].slice(0, 15));

console.log("H2. Headings");
for (const [h, want] of [["What you’ll bring", "R"], ["What you'll bring", "R"], ["What You Will Bring", "R"], ["What you’ll need", "R"],
  ["Who you are", "R"], ["What we’re looking for", "R"], ["What you’ll do", "K"], ["What you will do", "K"], ["Qualifications", "R"], ["Responsibilities", "K"]])
  ok(`under “${h}” the lines are ${want === "R" ? "Required" : "Task"}`, tagUnder(h) === want, tagUnder(h));

console.log("H3. Possessives");
const pos = eng.profile("x", "Understand the customer’s needs in detail.", 40).kw.map((c) => c.slice(3).toLowerCase());
ok("“the customer’s needs” keeps “customer” and no lone “s”", pos.some((t) => t.includes("customer")) && !pos.includes("s"), pos);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
