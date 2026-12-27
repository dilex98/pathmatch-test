/* study.test.js - field of study, high-school rule, 60/30/10, and the data that must survive a job refresh (Dec 28).
 * Run: node tests/study.test.js [folder]     (default ai-after). Real browser for part D. CVs are made up. */
const path = require("path"), fs = require("fs"), { spawn } = require("child_process");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
let pass = 0, fail = 0;
const ok = (w, c, g) => { if (c) { pass++; console.log("  ok   " + w); } else { fail++; console.log("  FAIL " + w + (g !== undefined ? "   got: " + JSON.stringify(g).slice(0, 400) : "")); } };
const need = (f) => { try { return require(path.join(dir, f)); } catch (e) { return null; } };
const S = need("study.js"), Sc = need("scoring.js"), N = need("study_noc.js");
(async () => {
  console.log("A. Reading what a posting asks");
  if (!S) { ok("study.js exists", false); console.log(`\n${pass} passed, ${fail} failed`); process.exit(1); }
  const rd = (t) => S.readPosting("", t), has = (r, l, ids) => r.level === l && ids.every((i) => r.subjects.includes(i));
  ok("level and fields in English", has(rd("Bachelor's degree in Accounting, Finance or a related field."), 4, ["acct", "fin"]), rd("Bachelor's degree in Accounting, Finance or a related field."));
  ok("and in French (“des” is not a high-school diploma)", has(rd("Baccalauréat en génie mécanique. Gestion des projets et des clients."), 4, ["mech"]), rd("Baccalauréat en génie mécanique. Gestion des projets et des clients."));
  ok("DEC in capitals is a diploma", has(rd("DEC en logistique requis"), 3, ["sc"]), rd("DEC en logistique requis"));
  for (const t of ["Shifts on Dec 21 and Dec 22.", "Own the master data of the warehouse.", "You are a master of your craft.", "1981 McGill College Avenue, Montreal", "Registered with the College of Nurses of Ontario", "A high degree of autonomy", "Bachelor's degree in business or a related field preferred", "No degree required", "Open to all college students"])
    ok("asks for no degree: “" + t + "”", rd(t).level === 0, rd(t));
  ok("“Bachelor's required, Master's preferred” asks for the bachelor's", rd("Bachelor's degree in Statistics required, Master's degree preferred").level === 4, rd("Bachelor's degree in Statistics required, Master's degree preferred"));
  ok("what follows “experience in” is not a field of study", !rd("Bachelor's degree or 5 years of experience in construction").subjects.includes("arch"), rd("Bachelor's degree or 5 years of experience in construction"));
  ok("“software engineering” is IT, not any engineering", JSON.stringify(S.subjects("degree in software engineering")) === '["cs"]', S.subjects("degree in software engineering"));

  console.log("B. Comparing with the CV");
  const cv = (t) => S.cvSubjects(t), r = (a, t) => S.compare(a, cv(t)).r;
  ok("the school's name is not the field", !cv("BComm, Accounting, John Molson School of Business").includes("biz") || cv("BComm, Accounting, John Molson School of Business").includes("acct"), cv("BComm, Accounting, John Molson School of Business"));
  ok("a course list is not a degree", cv("Relevant courses: Finance, Marketing").length === 0);
  const me = "Bachelor of Engineering, Mechanical Engineering", sc = "Bachelor of Commerce, Supply Chain Management", ac = "BComm Accounting";
  ok("same field", r(["mech"], me) === "match" && r(["acct"], ac) === "match");
  ok("any engineering takes any engineer", r(["eng"], me) === "match");
  ok("“business” takes a supply chain degree", r(["biz"], sc) === "match");
  ok("neighbours: electrical/mechanical, accounting/supply chain", r(["elec"], me) === "related" && r(["acct"], sc) === "related");
  ok("different: nursing/mechanical, computer science/accounting", r(["nurs"], me) === "other" && r(["cs"], ac) === "other");
  ok("a trade is not an industrial engineering degree (pipefitter)", r(S.subjects("pipefitter, Steamfitters, pipefitters and sprinkler system installers"), "Bachelor in Industrial Engineering") === "other", S.subjects("pipefitter, Steamfitters"));
  ok("one match in a list is enough", r(["nurs", "mech"], me) === "match");
  ok("no field named = the level is enough; unreadable = unknown", r([], me) === "any" && r(null, me) === "unknown" && r(["acct"], "Bachelor of Arts") === "unknown");

  console.log("C. The points");
  const E = (a, h, f) => Sc.education(a, h, f).pts;
  ok("the weights are 60/30/10", Sc.CAP.skills === 60 && Sc.CAP.education === 30 && Sc.CAP.credentials === 10, Sc.CAP);
  ok("match 30, neighbour 24, other 12", E(4, 4, "match") === 30 && E(4, 4, "related") === 24 && E(4, 5, "other") === 12, [E(4, 4, "match"), E(4, 4, "related"), E(4, 5, "other")]);
  ok("one level short halves, two gives none", E(4, 3, "match") === 15 && E(5, 3, "match") === 0);
  const rows = [{ n: "MRP", tag: "R", st: "M", kind: "s" }, { n: "SAP", tag: "R", st: "G", kind: "s" }];
  ok("no degree asked: scored out of 60, nothing lost", Sc.compute(rows, {}).available === 60);

  console.log("D. The data on the postings (lost once already when the list was refreshed)");
  const J = JSON.parse(fs.readFileSync(path.join(dir, "jobs.json"), "utf8")).jobs, c = (f) => J.filter(f).length;
  ok("at least 15% of the career-page postings carry the degree they ask for", c((j) => j.ea > 2) > J.length * 0.15, c((j) => j.ea > 2));
  ok("most of those name a field", c((j) => j.es) > c((j) => j.ea > 2) * 0.6, c((j) => j.es));
  ok("mandatory licences are there", c((j) => j.mh) > J.length * 0.02, c((j) => j.mh));
  ok("the official text gives a field for most occupations", N && N["21301"] === "mech" && Object.values(N).filter(Boolean).length > 150, N && N["21301"]);

  console.log("E. On the page");
  const { chromium } = require("playwright"), PORT = 8000 + (process.pid % 900);
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 800)); const b = await chromium.launch();
  try {
    const p = await b.newPage(), errs = []; p.on("pageerror", (e) => errs.push(String(e)));
    await p.goto(`http://127.0.0.1:${PORT}/index.html`);
    await p.waitForFunction(() => typeof DICT !== "undefined" && DICT && LIST_READY && CREDS && AI.strict && AI.bold, null, { timeout: 240000 });
    await p.evaluate((t) => { showPage("details"); $("paste").value = t; $("go").click(); }, "Alex Placeholder\n\nEXPERIENCE\nAccounting Clerk   May 2023-Present\n• Prepared invoices and bank reconciliations in Excel.\n\nEDUCATION\nBachelor of Commerce, Major in Accounting   2021-2025\n");
    await p.waitForFunction(() => CV && CV.base, null, { timeout: 60000 }); await p.waitForTimeout(1000);
    const g = await p.evaluate(() => {
      const mk = (o) => Object.assign({ company: "X", title: "Clerk", loc: "", date: "2026-12-01", type: "", sources: [], desc: "", id: "", dl: 0, lv: [1, ""], lg: "en", province: "QC", kw: ["Rs|Accounting", "Rs|SAP"], kt: 2, noc: null }, o);
      const run = (o) => { const j = mk(o), s = scoreJob(j); return { e: s.education, asked: s.eduAsked, av: s.available, txt: breakdown(j, s) }; };
      const real = SEED_JOBS();
      return { hs: run({ ea: 2 }), acct: run({ ea: 4, es: ["acct"] }), nurs: run({ ea: 4, es: ["nurs"] }), any: run({ ea: 4 }), pasted: run({ desc: "Bachelor's degree in accounting required." }), real };
      function SEED_JOBS() { return RES.length ? RES.filter((r) => r.j && r.j.es).length : JOBS.filter((j) => j.es).length; }
    });
    ok("the fields reach the page's own list of postings", g.real > 3000, g.real);
    ok("high school only: no education points, and it says why", !g.hs.asked && g.hs.av === 60 && /high school only/.test(g.hs.txt), g.hs);
    ok("accounting asked, accounting degree: 30, “Same field”", g.acct.e === 30 && /Same field/.test(g.acct.txt), g.acct);
    ok("nursing asked: 12, “A different field”", g.nurs.e === 12 && /different field/.test(g.nurs.txt), g.nurs);
    ok("a posting naming no field: 30", g.any.e === 30, g.any);
    ok("a pasted posting is read the same way", g.pasted.e === 30 && /Accounting/.test(g.pasted.txt), g.pasted);
    ok("the card says /60, /30, /10", /Skills \d+\/60/.test(g.acct.txt) && /\/30/.test(g.acct.txt) && /\/10/.test(g.acct.txt));
    /* the table and the score must say the same thing about a skill that only comes from a degree (I-16) */
    const half = await p.evaluate(() => {
      const f = cvFound(), n = Object.keys(f).find((k) => f[k].half); if (!n) return null;
      const j = { company: "X", title: "Clerk", loc: "", date: "2026-12-01", type: "", sources: [], desc: "Requirements:\n- " + n + "\n- Excel", id: "", dl: 90, lv: [1, ""], lg: "en", province: "QC", kw: null, kt: 0 };
      const row = mapData(j).rows.find((x) => x.n === n), d = document.createElement("div"); d.innerHTML = mapPanel(j);
      const tr = [...d.querySelectorAll("tr")].find((t) => t.querySelector(".sn") && t.querySelector(".sn").textContent === n);
      return { n, table: row && row.st, score: (rowsOf(j).find((x) => x.n === n) || {}).st, btn: tr && tr.querySelectorAll('[data-claim="M"]').length, txt: tr && tr.innerText };
    });
    ok("a skill that only comes from the degree is Close in the table and in the score, and can be confirmed", half && half.table === "R" && half.score === "R" && half.btn === 1 && /counts half/.test(half.txt), half);
    ok("no page errors", errs.length === 0, errs);
  } finally { await b.close(); srv.kill(); }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
