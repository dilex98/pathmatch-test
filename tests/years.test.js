/* years.test.js - the years of experience a posting asks for (Dec 28). Run: node tests/years.test.js [folder] (default ai-after) */
const path = require("path"), fs = require("fs"), dir = path.join(__dirname, "..", process.argv[2] || "ai-after"), J = require(path.join(dir, "jobmeta.js"));
let pass = 0, fail = 0; const ok = (w, c, g) => { if (c) { pass++; console.log("  ok   " + w); } else { fail++; console.log("  FAIL " + w + "   got: " + JSON.stringify(g)); } };
const y = (t) => (J.yearsAsked(t) || {}).min;
for (const [t, n] of [["About the role\n4–7 years in product management, with direct ownership of a product", 4], ["Requirements\n1–3 years of experience in IT support", 1], ["Minimum de dix (10) années d’expérience en sécurité, dont un minimum de cinq (5) ans en architecture", 10],
  ["7+ years in B2B marketing, with real depth in demand generation", 7], ["One to three years of experience in a technical support role", 1], ["At least 12 months of experience working as a Copywriter", 1],
  ["Posséder de 3 à 5 ans d’expérience en administration, idéalement en ressources humaines.", 3], ["Experience\n8+ years", 8], ["Minimum of 3 years’ experience as a practising lawyer, OR 7 years' as a paralegal", 3],
  ["Experience: 2 years to less than 3 years or equivalent experience", 2], ["You have over 20 years of relevant experience in loads", 20]]) ok(`${n}: “${t.replace(/\n/g, " / ")}”`, y(t) === n, y(t));
for (const t of ["With over 20 years of experience providing the best logistics solutions, Acme is hiring.", "We have been in business for 25 years", "You must be at least 18 years of age", "This is a 2-year contract", "Four-year or graduate degree in sales",
  "Experience working with children ages 2 – 12 years old", "3 years of experience preferred", "100% parental leave top-up for up to 6 months"]) ok(`none: “${t}”`, y(t) === undefined, y(t));
const l = (t, d) => J.jobLevel(t, d, "").lvl;
ok("the level uses the years: “Drafter”, 5 years = senior", l("Drafter", "Duties\nDraw.\nFive (5) years of related work experience") === 3);
ok("a weak title gives way to the years: “Executive Associate”, 6 years", l("Research Associate", "About us\n6+ years of experience in research") === 3, l("Research Associate", "About us\n6+ years of experience in research"));
ok("a clear title still wins: “Junior Analyst”, 5 years", l("Junior Analyst", "5 years of experience") === 1);
const a = JSON.parse(fs.readFileSync(path.join(dir, "jobs.json"), "utf8")).jobs.filter((j) => j.lv && /posting asks for/.test(j.lv[1])).length;
ok("the stored postings carry it (at least 3,000 levels come from the years)", a >= 3000, a);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
