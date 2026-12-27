/* claims.test.js - the applicant's own answers on a posting's keyword table, in a real browser (desktop and phone).
 * Run: node tests/claims.test.js [folder]      (default ai-after). The CV is made up.
 * Checks that:
 *   C0 the AI box says, for each skill, how many of the top 10 jobs ask for it (the same top 10 the person sees);
 *   C1 a Gap offers "Some of it -> Close" and "Yes -> Match"; a Close offers "-> Match"; a Match offers nothing;
 *   C2 an answer changes nothing until the applicant recalculates, and the page asks: now, or review the rest first;
 *   C3 "review the rest first" keeps the answers waiting, in a smaller bar, until "Recalculate my top 10";
 *   C4 after recalculating, the score, the card counts and the table agree (I-16), the posting's score went up,
 *      and the row says "You said ... Not written on your CV";
 *   C5 the answer counts in every posting with the same keyword; Remove takes it away again;
 *   C6 answers belong to this CV: kept when the page is opened again, gone for another CV;
 *   C7 the hint: our AI's, when the posting's sentence and a CV sentence share a skill; a plain one when a CV sentence uses
 *      a phrase's main (last) word; none for a common word, and none on a Close row.
 */
const path = require("path");
const { spawn } = require("child_process");
const { chromium, devices } = require("playwright");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const PORT = 8000 + (process.pid % 900);

const CV = `Robin Placeholder
robin@example.com

SUMMARY
Supply chain coordinator with six years in industrial distribution and manufacturing.

EXPERIENCE
Supply Chain Coordinator    May 2020 - Present
Northfield Plastics Inc., Laval, QC
• Coordinated with suppliers to ship orders and track every shipment.
• Analyzed and generated purchase orders and kept them up to date in the ERP.
• Processed customer orders from the daily queue and confirmed ship dates.
• Ran MRP every week and kept inventory levels and inventory accuracy on target.
• Prepared weekly reports on KPIs for the procurement team in Excel and Power BI.
• Worked with carriers on freight rates and calculated shipping costs for each order.

EDUCATION
Bachelor of Commerce, Supply Chain Management, 2019
`;
const CV2 = CV.replace("Robin Placeholder", "Sam Placeholder").replace("six years", "five years");

let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log("  ok   " + what); } else { fail++; console.log("  FAIL " + what + (got !== undefined ? "   got: " + JSON.stringify(got).slice(0, 500) : "")); } };

(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch();
  try {
    for (const [label, opts] of [["desktop", { viewport: { width: 1280, height: 900 } }], ["phone", devices["iPhone 13"]]]) {
      console.log(`\n== ${label}`);
      const ctx = await browser.newContext(opts);
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto(`http://127.0.0.1:${PORT}/index.html`);
      await page.waitForFunction(() => typeof DICT !== "undefined" && DICT && JOBS.length > 1000 && AI.strict && AI.bold, null, { timeout: 180000 });
      const read = async (cv) => {
        await page.evaluate((t) => { showPage("details"); $("paste").value = t; $("go").click(); }, cv);
        await page.waitForFunction(() => CV && SCORING === "" && RES.some((r) => r.s), null, { timeout: 300000, polling: 500 });
        await page.waitForTimeout(1500);
        await page.waitForFunction(() => SCORING === "", null, { timeout: 300000, polling: 500 });
      };
      await read(CV);

      console.log("C0. The AI box says how many of the top 10 jobs ask for each skill");
      const box = await page.evaluate(() => {
        const top = rankPool(50, 2).all.slice(0, 10).map((r) => r.j);
        const items = [...document.querySelectorAll("#aipanel li")].map((li) => li.innerText);
        const names = Object.keys(CV.ai).concat(Object.keys(CV.aiAsk));
        const want = names.map((n) => [n, top.filter((j) => (rowsOf(j) || []).some((x) => x.n === n)).length]);
        return { items, want, waiting: /Counting how many/.test(document.getElementById("aipanel") ? document.getElementById("aipanel").innerText : "") };
      });
      ok("every AI skill in the box says how many of the top 10 jobs ask for it", box.items.length > 0 && box.items.every((s) => /of your top 10 jobs|not asked for by your top 10 jobs|your top 10 jobs ask for the broader/.test(s)), box);
      ok("the number is the top 10 the person sees", box.want.every(([n, k]) => box.items.some((s) => s.includes(n) && (k ? s.includes(k + " of your top 10 jobs") : /not asked for|ask for the broader/.test(s)))), box);
      ok("no \u201ccounting\u2026\u201d left once the jobs are scored", !box.waiting, box);

      /* a posting from the top 10 with a full text, a Gap that is a real phrase or skill, and a Close if there is one */
      const pick = await page.evaluate(() => {
        for (const r of rankPool(10, 2).all) {
          if (isOcc(r.j) || !r.j.id) continue;
          const rows = rowsOf(r.j) || [];
          const gap = rows.find((x) => x.st === "G" && Scoring.weight(x) > 0 && !x.cred);
          if (gap) return { k: jkey(r.j), title: r.j.title, gap: gap.n, close: (rows.find((x) => x.st === "R" && Scoring.weight(x) > 0 && !x.cred) || {}).n || null, total: r.s.total };
        }
        return null;
      });
      ok("a top-10 posting with a Gap to answer", !!pick, pick);
      if (!pick) { await ctx.close(); continue; }
      console.log(`     posting: ${pick.title} (${pick.total}); gap "${pick.gap}"; close "${pick.close}"`);
      /* the keyword table of that posting, drawn where the test can click it */
      const draw = () => page.evaluate(async (k) => {
        const j = JOBS.find((x) => jkey(x) === k);
        if (needsText(j)) await ensureText(j);
        let box = document.getElementById("t-map");
        if (!box) { box = document.createElement("div"); box.id = "t-map"; document.body.prepend(box); }
        box.innerHTML = mapPanel(j);
        return true;
      }, pick.k);
      await draw();

      console.log("C1. What each row offers");
      const offers = await page.evaluate((p) => {
        const rowOf = (n) => [...document.querySelectorAll("#t-map tr")].find((tr) => tr.querySelector(".sn") && tr.querySelector(".sn").textContent === n);
        const btns = (n) => { const tr = rowOf(n); return tr ? [...tr.querySelectorAll("[data-claim]")].map((b) => b.dataset.claim) : null; };
        const m = [...document.querySelectorAll("#t-map tr.r-M .sn")][0];
        return { gap: btns(p.gap), close: p.close ? btns(p.close) : null, match: m ? btns(m.textContent) : [] };
      }, pick);
      ok("a Gap offers Close and Match", JSON.stringify(offers.gap) === '["R","M"]', offers);
      ok("a Close offers Match only", !pick.close || JSON.stringify(offers.close) === '["M"]', offers);
      ok("a Match offers nothing", offers.match && offers.match.length === 0, offers);

      console.log("C8. Answering keeps your place in the table (Dec 27)");
      /* the real card of that posting, opened as the applicant would; a small box, so its table has to scroll here
         (real tables on long postings do) */
      await page.addStyleTag({ content: ".mapscroll{max-height:160px !important}" });
      const opened = await page.evaluate(async (k) => {
        showPage("matches");
        await new Promise((r) => setTimeout(r, 300));
        const d = cardEl(k);
        if (!d) return false;
        d.open = true; d.dispatchEvent(new Event("toggle"));
        const j = JOBS.find((x) => jkey(x) === k);
        if (needsText(j)) await ensureText(j);
        refreshSlot(j);
        return !!d.querySelector(".mapscroll");
      }, pick.k);
      await page.waitForTimeout(500);
      const deep = !opened ? null : await page.evaluate((k) => {
        const card = cardEl(k), box = card.querySelector(".mapscroll");
        const rows = [...box.querySelectorAll("tr")].filter((tr) => tr.querySelector('[data-claim="R"],[data-claim="M"]'));
        const tr = rows[Math.floor(rows.length * 0.7)] || rows[rows.length - 1];
        if (!tr) return null;
        card.scrollIntoView({ block: "start" });
        box.scrollTop = tr.offsetTop - box.clientHeight / 2;
        const b = tr.querySelector('[data-claim="R"]') || tr.querySelector('[data-claim="M"]');
        b.setAttribute("data-test-pick", "1");
        return { n: b.dataset.cn, scroll: box.scrollTop, y: tr.getBoundingClientRect().top, rows: rows.length };
      }, pick.k);
      const where = (n) => page.evaluate(([k, n]) => {
        const card = cardEl(k), box = card && card.querySelector(".mapscroll");
        const b = box && [...box.querySelectorAll("[data-cn]")].find((x) => x.dataset.cn === n);
        return b ? { top: box.scrollTop, y: b.closest("tr").getBoundingClientRect().top } : null;
      }, [pick.k, n]);
      ok("the posting card opens with a scrolling keyword table", !!deep && deep.scroll > 20, deep);
      if (deep && deep.scroll > 20) {
        /* a tap where the button already is (Playwright's own click would scroll the page to it first) */
        const before = await where(deep.n);
        await page.evaluate(() => document.querySelector('[data-test-pick="1"]').click());
        await page.waitForTimeout(300);
        const p1 = await where(deep.n);
        deep.y = before.y;
        ok("answering does not send the table back to the top", p1 && p1.top > 20, [deep, p1]);
        ok("the answered keyword stays where it was on the screen (within 4 px)", p1 && Math.abs(p1.y - deep.y) <= 4, [deep.y, p1]);
        await page.evaluate(([k, n]) => { const b = [...cardEl(k).querySelectorAll('[data-claim="undo"]')].find((x) => x.dataset.cn === n); if (b) b.click(); }, [pick.k, deep.n]);
        await page.waitForTimeout(300);
        const p2 = await where(deep.n);
        ok("Undo keeps the place too", p2 && Math.abs(p2.y - deep.y) <= 4, [deep.y, p2]);
      }
      await page.evaluate((k) => { const d = cardEl(k); if (d) d.open = false; showPage("details"); }, pick.k);
      console.log("C2. Nothing changes until the applicant recalculates; the page asks");
      await page.locator(`#t-map tr:has(.sn:text-is("${pick.gap.replace(/"/g, '\\"')}")) [data-claim="M"]`).first().click();
      let st = await page.evaluate((k) => ({ total: RES.find((r) => jkey(r.j) === k).s.total, bar: !document.getElementById("claimbar").hidden, text: document.getElementById("claimbar").innerText,
        now: !!document.querySelector('#claimbar [data-claimgo="now"]'), later: !!document.querySelector('#claimbar [data-claimgo="later"]') }), pick.k);
      ok("the score has not changed yet", st.total === pick.total, st);
      ok("the bar asks: recalculate now, or review the rest of the top 10 first", st.bar && st.now && st.later && /Recalculate my top 10 now/.test(st.text) && /Review the rest of my top 10 first/.test(st.text), st);
      await draw();
      const waiting = await page.evaluate((n) => { const tr = [...document.querySelectorAll("#t-map tr")].find((t) => t.querySelector(".sn") && t.querySelector(".sn").textContent === n); return tr && tr.innerText; }, pick.gap);
      ok("the row says the answer counts when you recalculate", /counts when you recalculate/.test(waiting || ""), waiting);

      console.log("C3. Review the rest first");
      await page.click('#claimbar [data-claimgo="later"]');
      st = await page.evaluate(() => ({ text: document.getElementById("claimbar").innerText, later: !!document.querySelector('#claimbar [data-claimgo="later"]'), pend: pendingCount() }));
      ok("the answer waits, in a smaller bar with one button", st.pend === 1 && !st.later && /1 keyword changed/.test(st.text) && /Recalculate my top 10/.test(st.text), st);
      if (pick.close) {
        await draw();
        await page.locator(`#t-map tr:has(.sn:text-is("${pick.close.replace(/"/g, '\\"')}")) [data-claim="M"]`).first().click();
        st = await page.evaluate(() => ({ text: document.getElementById("claimbar").innerText, pend: pendingCount() }));
        ok("a second answer is added to the waiting ones, without asking again", st.pend === 2 && /2 keywords changed/.test(st.text), st);
      }

      console.log("C4. Recalculate: score, card and table agree");
      await page.click('#claimbar [data-claimgo="now"]');
      await page.waitForFunction(() => SCORING === "" && RES.some((r) => r.s), null, { timeout: 300000, polling: 500 });
      await page.waitForTimeout(1000);
      await draw();
      const after = await page.evaluate((p) => {
        const r = RES.find((x) => jkey(x.j) === p.k), rows = rowsOf(r.j), nc = Scoring.counts(rows);
        const lead = document.querySelector("#t-map p.note b").textContent;
        const tr = [...document.querySelectorAll("#t-map tr")].find((t) => t.querySelector(".sn") && t.querySelector(".sn").textContent === p.gap);
        return { total: r.s.total, nc, lead, row: tr && tr.innerText, bar: document.getElementById("claimbar").hidden, mine: rows.filter((x) => x.mine).map((x) => x.n) };
      }, pick);
      ok(`the posting's score went up (${pick.total} -> ${after.total})`, after.total > pick.total, after);
      ok("the card's count and the score's count are the same", after.lead === `${after.nc.matched} Match · ${after.nc.close} Close · ${after.nc.gap} Gap`, after);
      ok("the row says “You said you have this” and “Not written on your CV”, with Remove", /You said you have this/.test(after.row || "") && /Not written on your CV/.test(after.row || "") && /Remove/.test(after.row || ""), after);
      ok("the bar is gone", after.bar === true, after);

      console.log("C5. Every posting with the same keyword; Remove");
      const others = await page.evaluate((n) => RES.filter((r) => r.s && (rowsOf(r.j) || []).some((x) => x.n === n)).map((r) => (rowsOf(r.j) || []).find((x) => x.n === n).st), pick.gap);
      ok(`the answer counts in every posting that asks for "${pick.gap}" (${others.length})`, others.length > 0 && others.every((s) => s === "M"), others.slice(0, 10));
      await page.locator(`#t-map tr:has(.sn:text-is("${pick.gap.replace(/"/g, '\\"')}")) [data-claim=""]`).first().click();
      await page.click('#claimbar [data-claimgo="now"]');
      await page.waitForFunction(() => SCORING === "" && RES.some((r) => r.s), null, { timeout: 300000, polling: 500 });
      await page.waitForTimeout(1000);
      const back = await page.evaluate((p) => ({ st: (rowsOf(JOBS.find((j) => jkey(j) === p.k)) || []).find((x) => x.n === p.gap).st, on: Object.keys(CLAIMS.on).length }), pick);
      ok("Remove takes the answer away again (back to Gap)", back.st === "G", back);

      console.log("C6. Answers belong to this CV");
      const kept = await page.evaluate(() => Object.keys(CLAIMS.on).length);
      await page.reload();
      await page.waitForFunction(() => typeof DICT !== "undefined" && DICT && JOBS.length > 1000 && AI.strict, null, { timeout: 180000 });
      await read(CV);
      const k2 = await page.evaluate(() => Object.keys(CLAIMS.on).length);
      ok(`kept when the page is opened again with the same CV (${kept})`, k2 === kept, [kept, k2]);
      await read(CV2);
      const k3 = await page.evaluate(() => Object.keys(CLAIMS.on).length);
      ok("gone for another CV", k3 === 0, k3);

      console.log("C7. Our AI's hint");
      const hint = await page.evaluate(() => {
        const j = { title: "Logistics Coordinator", company: "Test", id: "", kw: null, sources: [], desc: "Responsibilities\nReview daily sales order queues and process orders according to customer requirements and requested ship dates.\nPrioritize and coordinate rush and international shipments with carriers." };
        const m = mapData(j);
        return m.rows.filter((x) => x.counted && x.st !== "M").map((x) => [x.n, claimHint(m, x)]).filter((x) => x[1]);
      });
      ok("at least one Gap gets a hint, and every hint quotes a sentence of the CV", hint.length > 0 && hint.every((h) => CV.includes(h[1].line)), hint);
      const words = await page.evaluate(() => {
        const j = { title: "Shipping Coordinator", company: "Test3", id: "", kw: null, sources: [], desc: "Responsibilities\nMonitor shipping schedules, transportation costs, and delivery performance.\nGenerate tracking information and provide shipment updates to customers." };
        const m = mapData(j), get = (n) => { const x = m.rows.find((r) => r.n === n); return x ? claimHint(m, x) : "no row"; };
        return { costs: get("transportation costs"), tracking: get("Generate tracking information"), html: m.rows.filter((x) => x.st === "R").map((x) => claimHintHtml(m, x)).join("") };
      });
      ok("a phrase's main word points to the CV sentence that uses it (\u201ctransportation costs\u201d -> \u201cshipping costs\u201d)", words.costs && words.costs.kind === "word" && /shipping costs/.test(words.costs.line), words);
      ok("a common last word gives no hint (\u201cGenerate tracking information\u201d)", words.tracking === null || words.tracking === "no row", words);
      ok("a Close row gets no hint (it already shows its CV line)", words.html === "", words);
      ok("no error on the page", errors.length === 0, errors);
      if (label === "phone") {
        await page.evaluate(() => { CLAIMS.pending = { x: { st: "M", n: "x" } }; CLAIM_LATER = false; updateClaimBar(); });
        const fit = await page.evaluate(() => { const b = document.getElementById("claimbar").getBoundingClientRect(); return b.left >= 0 && b.right <= window.innerWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1; });
        ok("the bar fits a phone screen", fit);
        await page.locator("#claimbar").screenshot({ path: path.join(require("os").tmpdir(), "claimbar_phone.png") }).catch(() => {});
      }
      await ctx.close();
    }
  } finally { await browser.close(); srv.kill(); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
