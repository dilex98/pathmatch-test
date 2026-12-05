/* implied.test.js - skills that go with a job title (tools/implied.js) and words read in the wrong sense
 * (tools/sense_guard.py). Node, no browser. Run: node tests/implied.test.js [folder]   (default ai-after)
 * Made-up postings and lines. Each check fails on the version before Dec 4 (no implied.js, no sense guard):
 *   I1 an employer, and a template ad, count once; no language   I2 a skill every posting asks is not "implied"
 *   I3 title words                    I4 never down to one vague word
 *   G1 a guarded word no longer gives the skill; other spellings still do, and the word still gives other skills
 *   G2 the real list: "restorations" (dental) is no longer heritage conservation, "defense des interets" no longer
 *      Defence systems, software "design reviews" no longer Mechanical design
 */
const fs = require("fs"), path = require("path");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log("  ok   " + what); } else { fail++; console.log("  FAIL " + what + (got !== undefined ? "   got: " + JSON.stringify(got).slice(0, 400) : "")); } };
let I = null;
try { I = require(path.join(dir, "implied.js")); } catch (e) { ok("implied.js is in the site", false, e.message); }

if (I) {
  const job = (company, title, sk) => ({ company, title, kw: sk.map((s) => "Rs|" + s) });
  const filler = []; for (let i = 0; i < 300; i++) filler.push(job("Filler " + i, "Office clerk " + (i % 7), ["Communication", i % 2 ? "Excel" : "Typing"]));
  console.log("I1. An employer counts once");
  const one = []; for (let i = 0; i < 11; i++) one.push(job("Clinic Chain", "Dental assistant", ["Heavy civil construction", "Communication"]));
  ok("11 copies of one employer's ad suggest nothing", I.suggest(I.index(filler.concat(one)), "Dental Assistant") === null);
  const many = []; for (let i = 0; i < 6; i++) many.push(job("Plant " + i, "Production Coordinator", ["Production planning", "Communication", i < 2 ? "Welding" : "Scheduling", "Own skill " + i]));
  const s = I.suggest(I.index(filler.concat(many)), "Production Coordinator");
  ok("6 employers asking for Production planning suggest it", s && s.skills.some((x) => x.n === "Production planning"), s);
  const tpl = []; for (let i = 0; i < 8; i++) tpl.push(job("Clinic " + i, "Dental assistant", ["Heavy civil construction", "Communication"]));
  ok("one template ad under 8 employer names suggests nothing (it counts once)", I.suggest(I.index(filler.concat(tpl)), "Dental Assistant") === null);
  const lang = []; for (let i = 0; i < 6; i++) lang.push(job("Shop " + i, "Bilingual cashier", ["French", "Cash handling", "Own " + i]));
  const sl = I.suggest(I.index(filler.concat(lang)), "Cashier");
  ok("a language is never suggested from a title", sl && !sl.skills.some((x) => x.n === "French") && sl.skills.some((x) => x.n === "Cash handling"), sl);
  ok("a skill asked by only 2 of 6 employers is not suggested", s && !s.skills.some((x) => x.n === "Welding"), s);
  console.log("I2. A skill every posting asks is not implied");
  ok("Communication (asked everywhere) is not suggested", s && !s.skills.some((x) => x.n === "Communication"), s);
  console.log("I3. Title words");
  ok("“Coordinator, Production” is production coordinator", I.words("Coordinator, Production").join(" ") === "production coordinator", I.words("Coordinator, Production"));
  ok("seniority, shift and place are dropped", I.words("Senior Production Coordinator - Night Shift (Laval)").join(" ") === "production coordinator", I.words("Senior Production Coordinator - Night Shift (Laval)"));
  ok("the employer after “at” is dropped", I.words("Production Coordinator at Acme Inc").join(" ") === "production coordinator");
  ok("plural and accents fold", I.words("Coordonnatrice des opérations").join(" ") === "coordonnatrice operation", I.words("Coordonnatrice des opérations"));
  console.log("I4. Never down to one vague word");
  ok("“Night Coordinator” with no postings gives nothing (not every coordinator's skills)", I.suggest(I.index(filler.concat(many)), "Gizmo Coordinator") === null);
}

console.log("G1. The sense guard");
const M = require(path.join(dir, "matcher.js"));
const mk = (guard) => M.engine({ skills: [{ n: "Heavy civil construction", s: "library", a: ["heavy civil", "dams", "tunnels"] }, { n: "Dental care", s: "curated", a: ["dams", "dental"] }], sense_guard: guard });
const g = mk(["Heavy civil construction|dams"]), u = mk([]);
ok("without the guard, “dams” gives Heavy civil construction (the old behaviour)", !!u.find("Place rubber dams before treatment", false)["Heavy civil construction"]);
ok("with it, “rubber dams” no longer does", !g.find("Place rubber dams before treatment", false)["Heavy civil construction"], Object.keys(g.find("Place rubber dams before treatment", false)));
ok("the word still gives its other skill", !!g.find("Place rubber dams before treatment", false)["Dental care"]);
ok("other spellings still count (“heavy civil”, “tunnels”)", !!g.find("Heavy civil projects and tunnels", false)["Heavy civil construction"]);
ok("on a CV too", !g.findCv("EXPERIENCE\nPlaced rubber dams for patients")["Heavy civil construction"]);

console.log("G2. The real list");
const D = JSON.parse(fs.readFileSync(path.join(dir, "skills.json"), "utf8"));
const G = new Set(D.sense_guard || []);
ok("the site's dictionary carries a guard list", G.size > 100, G.size);
const names = new Set(D.skills.map((x) => x.n));
ok("every guarded skill is in the dictionary", [...G].every((k) => names.has(k.split("|")[0])));
const E = M.engine(D);
const cases = [["Place temporary restorations and take preliminary impressions", "Heritage building conservation"],
  ["Expérience en matière de défense des intérêts et de politiques publiques", "Defence systems"],
  ["Raise how the team builds: design reviews, testing against real dependencies", "Mechanical design"]];
for (const [line, sk] of cases) ok(`“${line.slice(0, 45)}…” is not ${sk}`, !E.find(line, false)[sk], Object.keys(E.find(line, false)));
ok("a real civil-works line still is", !!E.find("Experience on heavy civil projects such as dams and tunnels", false)["Heavy civil construction"]);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
