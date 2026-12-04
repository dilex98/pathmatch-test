/* ai_regress.test.js - every problem found with the sample CVs on Nov 29 must stay fixed. Real browser.
 * Run: node tests/ai_regress.test.js [folder]      (default ai-after)
 * The CVs below are made up; they copy the SHAPE of each problem (a PDF line break, a date line, a heading in
 * capitals...), never a real person's text. Each check names the problem it guards:
 *   P1  ticks made on another CV, or in another test copy, were counted ("Manufacturing experience" on CV 4)
 *   P2  lines that are not sentences were read: dates, titles, employers, headings in capitals, half sentences
 *   P3  the AI echoed the dictionary ("Problem-solving methodologies" next to "problem solving")
 *   P4  good finds were thrown away because the skill's own name is not one of its search words ("Phone handling")
 *   P5  an e-mail address was read as a skill ("recruiting@..." -> Recruitment)
 *   P6  half sentences in a posting were Gaps ("safely operate powered", "Coordinate domestic")
 *   P7  the posting table counted skills from the company part that the score leaves out ("Integrity")
 *   P8  the card showed the job title as a red Gap, though title words earn nothing; "ll bring" from "What you'll bring"
 */
const path = require("path");
const { spawn } = require("child_process");
const { chromium } = require("playwright");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const PORT = 8000 + (process.pid % 900);

const CV_A = `Sam Placeholder
sam@example.com

EXPERIENCE
Maintenance Planner    March 2024-Present
Northfield Plastics Inc., Laval, QC
• Carried out scheduled inspections, preventive maintenance, and
repairs of pumps, motors and conveyors.
• Coordinated with suppliers to ship orders and track every shipment.
• Placed outbound calls to clients and logged every request.
• Core competencies: teamwork, attention to detail, problem solving
Field Technician    02/2021 - 02/2024,    Gatineau, QC
• Prepared weekly progress reports and communicated project updates to management.
• Checked client files for accuracy and missing details.

ÉCHANGE UNIVERSITAIRE EN ALLEMAGNE
Exchange semester, mechanical engineering courses

EDUCATION
Bachelor of Engineering, 2020
`;
const CV_B = CV_A.replace("Sam Placeholder", "Robin Placeholder").replace("Laval", "Longueuil");

let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log("  ok   " + what); } else { fail++; console.log("  FAIL " + what + (got !== undefined ? "   got: " + JSON.stringify(got).slice(0, 600) : "")); } };

(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    /* P1: the browser already holds ticks from other CVs and an older copy of the site (no fingerprint) */
    await ctx.addInitScript(() => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("pm_extras", JSON.stringify([
          { k: "conf", t: "Manufacturing experience", w: "", y: "" },
          { k: "conf", t: "Python", n: "Python", cv: "someothercv", w: "", y: "" },
          { k: "tool", t: "AutoCAD", w: "", y: "" }]));
        sessionStorage.setItem("seeded", "1");
      }
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`http://127.0.0.1:${PORT}/index.html`);
    await page.waitForFunction(() => typeof DICT !== "undefined" && DICT && AI.strict && AI.bold, null, { timeout: 120000 });
    const read = async (cv) => {
      await page.evaluate((t) => { showPage("details"); $("paste").value = t; $("go").click(); }, cv);
      await page.waitForFunction(() => CV && CV.aiAt !== undefined, null, { timeout: 60000 });
      await page.waitForTimeout(1200);
    };
    await read(CV_A);

    console.log("P1. Ticks belong to the CV they were made on");
    let s = await page.evaluate(() => ({ all: Object.keys(DICT.findCv(CV.raw)), xtra: XTRA.map((x) => x.k + ":" + (x.n || x.t)), panel: $("cvread").innerText }));
    ok("a tick from an older copy (no fingerprint) is not counted", !s.all.includes("Manufacturing experience"), s.all);
    ok("a tick made on another CV is not counted", !s.all.includes("Python"));
    ok("both are gone from the browser", !s.xtra.some((x) => x.startsWith("conf:")), s.xtra);
    ok("the person's own extras are kept (AutoCAD)", s.xtra.includes("tool:AutoCAD") && s.all.includes("AutoCAD"), s);
    ok("the panel no longer says “you confirmed it earlier”", !/confirmed it earlier/.test(s.panel));
    const ask = await page.evaluate(() => Object.keys(CV.aiAsk));
    if (ask.length) {
      const n = ask[0];
      await page.evaluate(() => showPage("details"));
      await page.locator(`input[data-ai="${n}"]`).check();
      await page.waitForTimeout(1000);
      const t1 = await page.evaluate((n) => Object.keys(DICT.findCv(CV.raw)).includes(n), n);
      ok(`a tick on this CV counts ("${n}")`, t1);
      await read(CV_B);
      const t2 = await page.evaluate((n) => ({ all: Object.keys(DICT.findCv(CV.raw)).includes(n), xtra: XTRA.filter((x) => x.k === "conf").length }), n);
      ok("reading another CV drops that tick", !t2.all && t2.xtra === 0, t2);
      await read(CV_A);
    } else ok("the bold reader asks about something on the test CV", false, ask);

    console.log("P2. Only whole sentences are read");
    const L = await page.evaluate(() => aiLines(CV.base));
    const has = (re) => L.some((l) => re.test(l));
    ok("a date line is not read (“March 2024-Present”, “02/2021 - 02/2024”)", !has(/Present|02\/2021/), L);
    ok("an employer or place line is not read", !has(/Northfield|Gatineau/), L);
    ok("a heading in capitals is not read (ÉCHANGE UNIVERSITAIRE)", !has(/UNIVERSITAIRE/), L);
    ok("a sentence the PDF broke over two lines is read whole", L.includes("Carried out scheduled inspections, preventive maintenance, and repairs of pumps, motors and conveyors."), L);
    ok("its second half is never read alone", !L.some((l) => /^repairs of pumps/.test(l)));
    const found = await page.evaluate(() => Object.entries(CV.ai).concat(Object.entries(CV.aiAsk)).map(([n, f]) => n + " <- " + f.line));
    ok("no AI find comes from a line that is not a sentence", found.every((x) => !/Present|UNIVERSITAIRE|Northfield|Gatineau|02\/2021/.test(x)), found);
    ok("no “Executive presentations” or “Change management” from a date or a heading", !found.some((x) => /^(Executive presentations|Change management|Market research) </.test(x)), found);

    console.log("P3. The AI never echoes the dictionary");
    ok("no “Problem-solving methodologies” next to “problem solving”", !found.some((x) => /^Problem-solving methodologies/.test(x)), found);
    const echo = await page.evaluate(() => Object.entries(CV.ai).concat(Object.entries(CV.aiAsk)).filter(([n]) => Object.keys(DICT.findCv(CV.base)).includes(n)).map(([n]) => n));
    ok("no AI find is a skill the dictionary already read", echo.length === 0, echo);

    console.log("P4. A find is written with a word the dictionary reads back as that skill only");
    const w = await page.evaluate(() => ({ ph: aiWrite("Phone handling"), back: Object.keys(DICT.findCv("SKILLS\n" + aiWrite("Phone handling").t)), po: aiWrite("Process optimization"), pob: Object.keys(DICT.findCv("SKILLS\n" + aiWrite("Process optimization").t)) }));
    ok("“Phone handling” can be written, and reads back as Phone handling only", !!w.ph && w.back.length === 1 && w.back[0] === "Phone handling", w);
    ok("“Process optimization” reads back as itself, never only as its neighbour “Optimization”", w.pob.includes("Process optimization"), w);
    const every = await page.evaluate(() => { const bad = []; for (const m of [AI.strict, AI.bold]) for (const s of m.scores("x")) { const t = aiWrite(s.n); if (t) { const k = Object.keys(DICT.findCv("SKILLS\n" + t.t)); const extra = k.filter((x) => x !== s.n); if (!k.includes(s.n) || extra.join() !== t.also.join()) bad.push([s.n, t, k]); } } return bad; });
    ok("for every skill the AI knows, what it writes reads back as that skill (plus only the skills it declares)", every.length === 0, every.slice(0, 5));
    const sneaky = await page.evaluate(() => { const have = new Set(Object.keys(DICT.findCv(CV.base))); return Object.entries(CV.ai).concat(Object.entries(CV.aiAsk)).filter(([n, f]) => !aiWrite(n).also.every((x) => have.has(x) || aiShows(x, f.line))).map(([n]) => n); });
    ok("an AI find never adds a second skill that neither the CV nor its sentence shows", sneaky.length === 0, sneaky);
    const lc = await page.evaluate(() => [aiOk("Logistics coordination", new Set(), "Coordinated with suppliers to ship orders and track every shipment."), aiOk("Logistics coordination", new Set(), "Shipped orders to suppliers every week.")]);
    ok("“Logistics coordination” is allowed where the sentence says “Coordinate”, not where it does not", lc[0] === true && lc[1] === false, lc);
    const phone = await page.evaluate(() => Object.keys(CV.ai).concat(Object.keys(CV.aiAsk)));
    ok("“Phone handling” is offered for the phone-calls sentence", phone.includes("Phone handling"), phone);

    console.log("P5. An e-mail address or a link is not a skill");
    const em = await page.evaluate(() => [Object.keys(DICT.find("Please email recruiting@company.com or visit www.company.com/careers to apply.")), Object.keys(DICT.findCv("EXPERIENCE\nContact: recruiting.team@company.ca"))]);
    ok("no skill read from an e-mail address or a link (posting and CV)", em[0].length === 0 && em[1].length === 0, em);

    console.log("P6. Half sentences in a posting are not Gaps");
    const frag = await page.evaluate(() => ["safely operate powered", "occasionally lift", "Coordinate domestic", "documented according", "transportation environment", "process orders according"].filter((k) => DICT.usefulKw("Rt|" + k)));
    ok("the six fragments of CV 4's first posting are not counted", frag.length === 0, frag);
    const keep = await page.evaluate(() => ["warehouse management systems", "export paperwork", "handle complaints", "receive payment", "manage projects", "design reviews", "production environment", "supply chain planning"].filter((k) => !DICT.usefulKw("Rt|" + k)));
    ok("real phrases are still counted (handle complaints, design reviews, production environment...)", keep.length === 0, keep);

    console.log("P7. The posting table counts what the score counts");
    const tbl = await page.evaluate(() => {
      const j = { title: "Logistics Coordinator", company: "Test", desc: "Responsibilities\nCoordinate shipments and maintain inventory records.\nAbout us\nWe seek people of the highest integrity and foster an inclusive workplace and diversity.", id: "", kw: null, sources: [] };
      const m = mapData(j);
      return m.rows.filter((r) => r.kind === "skill" && r.tag === "About").map((r) => [r.n, r.counted]);
    });
    ok("a skill read in the company part is listed, not counted", tbl.length > 0 && tbl.every((r) => r[1] === false), tbl);
    const ai = await page.evaluate(() => {
      const j = { title: "Logistics Coordinator", company: "Test2", id: "", kw: null, sources: [],
        desc: "About us\nOur people drive change and keep projects on track for every customer.\nResponsibilities\nCoordinate with suppliers to ship orders and track every shipment across all carriers.\nPrepare progress reports and communicate project updates to management." };
      const m = mapData(j), kw = DICT.profile(j.title, j.desc, 40).kw.map((c) => c.slice(3));
      const rows = m.rows.filter((r) => r.e.ai);
      return { rows: rows.map((r) => [r.n, r.tag, r.counted]), kw };
    }).catch((e) => ({ err: String(e) }));
    ok("the table lists the AI's posting finds only from what the posting asks for, and counts them", !ai.err && ai.rows.length > 0 && ai.rows.every((r) => ["Required", "Task", "Preferred"].includes(r[1]) && r[2]), ai);
    ok("every AI find the table counts is also a keyword the score counts", !ai.err && ai.rows.every((r) => ai.kw.includes(r[0])), ai);

    console.log("P8. The card shows the keywords the score counts (no title word as a Gap)");
    const chips = await page.evaluate(() => {
      const j = { title: "Ecosystem Operations Specialist", company: "Test4", id: "", kw: null, sources: [], pasted: true,
        desc: "What you\u2019ll bring\nRelevant experience in partner operations, sales operations and order management.\nStrong Excel skills." };
      const html = skillsRow(j), rows = rowsOf(j) || [];
      const shown = [...html.matchAll(/<span class="(?:M|R|G)[^"]*"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
      return { shown, zero: rows.filter((x) => !(Scoring.weight(x) > 0 || x.cred)).map((x) => x.n) };
    });
    ok("no chip for a keyword the score does not count (the job title)", chips.shown.length > 0 && !chips.shown.some((n) => chips.zero.includes(n)), chips);
    ok("no \u201cll bring\u201d chip", !chips.shown.some((n) => /^ll /i.test(n)), chips);

    ok("no error on the page", errors.length === 0, errors);
    await ctx.close();
  } finally {
    await browser.close();
    srv.kill();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
