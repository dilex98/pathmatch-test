/* edu.test.js - education, certificates and courses into skills (Dilex, Dec 4: "go ahead with 3"). Real browser.
 * Run: node tests/edu.test.js [folder]      (default ai-after)
 * The CVs are made up. Each check fails on the version before this change:
 *   E1  a degree major the map did not know (Human resource management) gives the skills of its required courses,
 *       at half credit, labelled "draft, not yet reviewed"
 *   E2  a certificate the map did not know (PL-300) gives the skills its exam measures, as a Match, labelled draft
 *   E3  a school-project line in the education part is read by the AI, and only ever asked about, never counted
 *   E4  a course named in the education part is not mistaken for a degree, and a degree line is not read as a course
 */
const path = require("path");
const { spawn } = require("child_process");
const { chromium } = require("playwright");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const PORT = 8000 + (process.pid % 900);

const CV = `Alex Placeholder
alex@example.com

EXPERIENCE
Office Assistant    May 2023-Present
• Answered client questions by phone and e-mail and kept the client files up to date.

EDUCATION
Bachelor of Commerce, Major in Human Resource Management    2021-2025
Relevant courses: Database Management, International Business, Supply Chain Analytics,
and Statistical Models for Business Analytics
Academic project: built a warehouse layout simulation in Arena for a local retailer.
GPA 3.6

CERTIFICATIONS
Microsoft Certified: Power BI Data Analyst Associate (PL-300)
`;

let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log("  ok   " + what); } else { fail++; console.log("  FAIL " + what + (got !== undefined ? "   got: " + JSON.stringify(got).slice(0, 600) : "")); } };

(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`http://127.0.0.1:${PORT}/index.html`);
    await page.waitForFunction(() => typeof DICT !== "undefined" && DICT && AI.strict && AI.bold && CREDS, null, { timeout: 120000 });
    await page.evaluate((t) => { showPage("details"); $("paste").value = t; $("go").click(); }, CV);
    await page.waitForFunction(() => CV && CV.aiAt !== undefined, null, { timeout: 60000 });
    await page.waitForTimeout(1500);
    const f = await page.evaluate(() => { const o = cvFound() || {}; const r = {}; for (const k in o) r[k] = { via: o[k].via || "", half: !!o[k].half, ev: o[k].evidence || "", draft: !!o[k].draft }; return r; });
    const creds = await page.evaluate(() => cvCreds().map((c) => c.id + (c.draft ? " (draft)" : "")));

    console.log("E1. A degree major gives the skills of its required courses, at half credit, as a draft");
    ok("the HR major is recognised", creds.includes("deg-human-resources (draft)"), creds);
    for (const s of ["Compensation and benefits", "Employee and labour relations", "Training and development"])
      ok(`“${s}” comes from the degree, at half credit`, f[s] && f[s].via && f[s].half, f[s]);
    ok("and says which course, and that it is a draft", f["Compensation and benefits"] && /MANA 443/.test(f["Compensation and benefits"].ev) && /draft, not yet reviewed/.test(f["Compensation and benefits"].ev), f["Compensation and benefits"]);

    console.log("E2. A certificate gives the skills its exam measures, as a Match, as a draft");
    ok("PL-300 is recognised", creds.includes("cert-pl-300 (draft)"), creds);
    ok("“Power BI” counts in full", f["Power BI"] && !f["Power BI"].half, f["Power BI"]);
    ok("“Data cleaning” counts from “Prepare the data”, labelled draft", f["Data cleaning"] && /Prepare the data/.test(f["Data cleaning"].ev) && f["Data cleaning"].draft, f["Data cleaning"]);

    console.log("E3. School-project lines are read by the AI, and only asked about; course titles are left to the dictionary");
    const L = await page.evaluate(() => aiProjectLines(CV.base));
    ok("the academic project is read, without its label", L.includes("built a warehouse layout simulation in Arena for a local retailer."), L);
    ok("a course list is not read by the AI (the dictionary reads course titles)", !L.some((l) => /Database Management|Supply Chain Analytics/.test(l)), L);
    ok("...but the dictionary does read them", ["Database management", "Supply chain analytics"].every((s) => f[s]), Object.keys(f));
    ok("the degree line and the GPA are not read", !L.some((l) => /Bachelor|GPA/.test(l)), L);
    ok("the work part is not read as a project", !L.some((l) => /client questions/.test(l)), L);
    const lab = await page.evaluate(() => [aiProjectLines("EDUCATION\nCapstone project: designed a staffing plan for a hospital unit."), aiProjectLines("EDUCATION\nProjet de fin d'études : conception d'un entrepôt automatisé pour un client"), aiProjectLines("EDUCATION\nProjects: built a budget tracker in Excel; ran a survey of 200 students")]);
    ok("other labels: capstone, French, a list split on “;”", lab[0].length === 1 && lab[1].length === 1 && lab[2].length === 2, lab);
    const ai = await page.evaluate(() => ({ found: Object.keys(CV.ai), ask: Object.entries(CV.aiAsk).map(([n, x]) => [n, !!x.project, x.line]) }));
    const fromProj = ai.ask.filter((x) => x[1]);
    ok("the AI asks about something from the project (Warehouse operations)", fromProj.some((x) => x[0] === "Warehouse operations"), ai);
    ok("nothing from a project line is counted without a tick", !ai.found.some((n) => fromProj.some((x) => x[0] === n)), ai);
    const found = await page.evaluate(() => Object.values(CV.ai).map((x) => x.line));
    ok("the strict reader never reads a project line", !found.some((l) => L.includes(l)), found);
    const panel = await page.evaluate(() => $("cvread").innerText);
    ok("the box says the suggestion came from a school project", /from a school project you listed/.test(panel), panel.slice(0, 500));

    console.log("E4. A course is not a degree");
    ok("“International Business” in a course list does not make an International business degree", !creds.some((c) => /international-business/.test(c)), creds);
    ok("no page errors", errors.length === 0, errors);
  } finally {
    await browser.close();
    srv.kill();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
