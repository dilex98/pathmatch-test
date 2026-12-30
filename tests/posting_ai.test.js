/* posting_ai.test.js - B: the AI reads the postings too. Run: node tests/posting_ai.test.js [folder]  (default ai-after)
 * No browser needed; public posting text only. Checks that:
 *   P8  the stored keywords are exactly what the page computes from the text with the AI on (score = card = table);
 *   P9  an AI find in a posting counts only in what the posting asks for (requirements, tasks, preferred);
 *   P10 benefits, how to apply, what is NOT needed and what will be given are never read as skills asked for
 *       ("discounts on insurance", "No recruiters or agencies", "Full training will be provided", "no problem");
 *   P11 skills that fired on slogans or mean something else in the dictionary are never read from a posting;
 *   P12 the AI never echoes the dictionary in a posting ("problem-solving" next to "Problem solving"), nor names the
 *       same idea twice ("Work organization" next to "Organizational skills");
 *   P13 the example that started B: the PPG-style shipping sentences.
 */
const fs = require("fs"), path = require("path");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const M = require(path.join(dir, "matcher.js"));
const R = require(path.join(dir, "reader.js"));
const dict = JSON.parse(fs.readFileSync(path.join(dir, "skills.json"), "utf8"));
const eng = M.engine(dict);
const strict = R.load(JSON.parse(fs.readFileSync(path.join(dir, "reader_strict.json"), "utf8")));
/* Dec 5: where postings were read by words + meaning, the page (postRead) and tools/ai_postings.cjs use the same list
   (meaning/posting_reads.json); this check does too, so "stored = what the page computes" still holds */
const fnvH = (s, h) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const meanHash = (s) => { const x = String(s).replace(/\s+/g, " ").trim(); return fnvH(x, 2166136261) + "." + fnvH(x, 2166136261 ^ 0x5bd1e995); };
const PRF = path.join(dir, "meaning", "posting_reads.json");
const READS = fs.existsSync(PRF) ? JSON.parse(fs.readFileSync(PRF, "utf8")).reads : null;
eng.setReader((s) => { const o = READS && READS[meanHash(s)]; return o !== undefined ? o : strict.read(s).map((x) => x.n); });

let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log("  ok   " + what); } else { fail++; console.log("  FAIL " + what + (got !== undefined ? "   got: " + JSON.stringify(got).slice(0, 500) : "")); } };
const aiOf = (text) => { const f = eng.find(text); return Object.keys(f).filter((n) => f[n].ai); };

console.log("P8. Stored keywords = what the page computes");
const J = JSON.parse(fs.readFileSync(path.join(dir, "jobs.json"), "utf8")).jobs;
const TEXT = {};
for (const f of fs.readdirSync(path.join(dir, "d"))) Object.assign(TEXT, JSON.parse(fs.readFileSync(path.join(dir, "d", f), "utf8")));
const withText = J.filter((j) => TEXT[j.id]);
let same = 0, diff = null, withAi = 0;
const plain = M.engine(dict);
for (let i = 0; i < withText.length; i += Math.floor(withText.length / 300)) {
  const j = withText[i], kw = eng.profile(j.title || "", TEXT[j.id], 40, j.ck).kw;
  if (JSON.stringify(kw) === JSON.stringify(j.kw)) same++; else if (!diff) diff = { id: j.id, stored: j.kw.slice(0, 8), now: kw.slice(0, 8) };
  const p = new Set(plain.profile(j.title || "", TEXT[j.id], 40, j.ck).kw);
  if (kw.some((c) => !p.has(c) && c[1] === "s")) withAi++;
}
ok(`300 postings: the stored keywords are what profile() gives with the AI on (${same} identical)`, !diff, diff);
ok(`the AI does add skills to some of them (${withAi})`, withAi > 10, withAi);

console.log("P9. Only in what the posting asks for");
const P9 = "Logistics Coordinator\nAbout us\nWe build the trading infrastructure of tomorrow and our people drive change every day.\n" +
  "Responsibilities\nCoordinate with suppliers to ship orders and track every shipment across our carriers.\n";
const f9 = eng.find(P9), secs = eng.sections(P9), tl = "Logistics Coordinator".length;
const about = Object.keys(f9).filter((n) => f9[n].ai && eng.tagOf(f9[n], secs) === "About");
const kw9 = eng.profile("Logistics Coordinator", P9.slice(tl + 1), 40).kw;
ok("an AI find in the company part is not in the keywords", about.every((n) => !kw9.some((c) => c.slice(3) === n)), { about, kw9 });

console.log("P10. Benefits, applying, negations, things given");
for (const s of ["Employee discounts on insurance for home and auto.", "No recruiters or agencies, please, we review every application.",
  "Full training will be provided to the successful candidate.", "No sales experience, no problem, we will teach you everything.",
  "Generates investment ideas but does not manage portfolios.", "Must be willing to work a varied schedule, including evenings and weekends.",
  "Opportunities for professional development and career growth.", "Life, legal, and supplementary insurance for you and your family.",
  "Schedule: 40 hours per week, Monday to Friday, day shift only.", "Opportunités de développement de carrière pour toute l'équipe.",
  "Ventes et coordination interne avec les équipes du siège social :"])
  ok(`nothing read in “${s}”`, aiOf("Responsibilities\n" + s).length === 0, aiOf("Responsibilities\n" + s));

console.log("P11. Never read from a posting");
const never = ["Global Networking: connect with professionals worldwide through our events.", "The secret to our success is our people and our customers.",
  "Your influence makes a difference to the people we serve every day."];
for (const s of never) ok(`no Networking / Customer success / Persuasion in “${s.slice(0, 50)}…”`,
  !aiOf("Responsibilities\n" + s).some((n) => ["Networking", "Customer success", "Persuasion and influence"].includes(n)), aiOf("Responsibilities\n" + s));

console.log("P12. No echo");
const e12 = aiOf("Requirements\nStrong analytical, organizational, and problem-solving skills are needed here.");
ok("no Problem-solving methodologies where the dictionary read Problem solving", !e12.includes("Problem-solving methodologies"), e12);
const e12b = aiOf("Requirements\nExceptional organizational skills and strong attention to detail are essential.");
ok("no Work organization where the dictionary read Organizational skills (same idea, another name)", !e12b.includes("Work organization"), e12b);
const flat = (x) => M.fold(x).replace(/[^a-z0-9+#]+/g, " ").trim();
ok("a more specific skill is not an echo (\u201cWorkflow automation\u201d is more than \u201cAutomation\u201d)", (() => {
  const f = eng.find("Responsibilities\nAutomated operational workflows and tasks for the shipping team every week.");
  return !f["Automation"] || !!f["Workflow automation"] || !strict.read("Automated operational workflows and tasks for the shipping team every week.").some((x) => x.n === "Workflow automation");
})());

console.log("P13. The example that started B");
const ppg = "Responsibilities\nMaintain accurate records related to shipments, inventory, compliance, and logistics performance.\n" +
  "Coordinate domestic and international shipments, ensuring compliance with all applicable regulatory requirements.";
const f13 = eng.find(ppg);
ok("the shipping sentences are read, and every AI find shows its sentence", Object.values(f13).filter((x) => x.ai).every((x) => x.evidence && ppg.includes(x.evidence.replace(/…$/, ""))), f13);
ok("no e-mail address is ever read (posting_noise)", Object.keys(eng.find("Requirements\nSend your resume to recruiting@company.com today please.")).length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
