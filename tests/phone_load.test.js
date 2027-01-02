/* phone_load.test.js - the postings load on a phone, and when they cannot, the page says why (Dec 27: Dilex's phone
 * showed "Could not reach the server" and no postings). iPhone screen, real browser.
 * Run: node tests/phone_load.test.js [folder]   (default ai-after). Fails on the page before Dec 27.
 *   L1 with a CV already saved, the postings load, and the meaning model starts only after them (never both at once)
 *   L2 if the list cannot be downloaded (twice), the message says "could not download" and gives the reason
 *   L3 if something fails after the download, the message says so and shows the error, not "could not reach the server"
 */
const path = require("path");
const { spawn } = require("child_process");
const { chromium, devices } = require("playwright");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const PORT = 8000 + (process.pid % 900);
let pass = 0, fail = 0;
const ok = (w, c, g) => { if (c) { pass++; console.log("  ok   " + w); } else { fail++; console.log("  FAIL " + w + (g !== undefined ? "   got: " + JSON.stringify(g).slice(0, 400) : "")); } };
const CV = "Sam Placeholder\nsam@example.com\n\nEXPERIENCE\nWarehouse Associate    March 2022 - Present\n• Received and checked incoming deliveries against the paperwork.\n• Operated a forklift and kept inventory counts accurate in SAP.\n• Prepared shipping documents and coordinated with carriers for on-time delivery.\n• Used Excel to track stock levels and report discrepancies to the supervisor.\n\nSKILLS\nInventory management, shipping and receiving, forklift operation, Microsoft Excel, SAP, customer service\n";
async function open(browser, routeFn, init) {
  const ctx = await browser.newContext({ ...devices["iPhone 14"] });
  const page = await ctx.newPage();
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  if (routeFn) await page.route("**/jobs.json*", routeFn);
  if (init) await page.addInitScript(init);
  await page.goto(`http://127.0.0.1:${PORT}/index.html`);
  return { ctx, page };
}
const note = (page) => page.evaluate(() => (document.getElementById("liveNote") || {}).textContent || "");
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch();
  try {
    console.log("L1. Postings load; the meaning model waits for them");
    /* the list takes 12 s to come, as on a slow phone: without that, a model that does not wait goes unnoticed here */
    let { ctx, page } = await open(browser, async (r) => { await new Promise((z) => setTimeout(z, 12000)); await r.continue(); });
    await page.waitForFunction(() => typeof DICT !== "undefined" && DICT && AI.strict, null, { timeout: 120000 });
    await page.evaluate((t) => { showPage("details"); $("paste").value = t; $("go").click(); }, CV);
    await page.waitForFunction(() => LIST_READY || /could not|could not be/i.test((document.getElementById("liveNote") || {}).textContent), null, { timeout: 300000, polling: 50 });
/* the browser's own times: a stopwatch here runs late while the page is busy scoring (failed now and then until Jan 2) */
    const jobsAt = await page.evaluate(() => { const e = performance.getEntriesByType("resource").filter((x) => /\/jobs\.json/.test(x.name) && x.responseEnd > 0); return e.length ? Math.min(...e.map((x) => x.responseEnd)) : null; });
    ok("the postings are listed", (await page.evaluate(() => JOBS.length)) > 1000, await note(page));
    await page.waitForFunction(() => typeof MEAN !== "undefined" && MEAN.t0 !== undefined, null, { timeout: 180000 }).catch(() => {});
    const t0 = await page.evaluate(() => (typeof MEAN !== "undefined" ? MEAN.t0 : null));
    ok("the meaning model started only once the postings were in", t0 !== null && jobsAt !== null && t0 >= jobsAt, [t0, jobsAt]);
    await ctx.close();

    console.log("L2. The list cannot be downloaded");
    let hits = 0;
    ({ ctx, page } = await open(browser, (r) => { hits++; r.abort("connectionreset"); }));
    await page.waitForFunction(() => /download/i.test((document.getElementById("liveNote") || {}).textContent), null, { timeout: 60000 }).catch(() => {});
    const n2 = await note(page);
    ok("the message says the postings could not be downloaded, with the reason", /Could not download the postings \(.+\)/.test(n2), n2);
    ok("it tried twice before giving up", hits >= 2, hits);
    console.log("L4. The top 10 says why there is nothing, instead of \u201cNone of the 0 postings fits\u201d");
    await page.waitForFunction(() => typeof DICT !== "undefined" && DICT && AI.strict, null, { timeout: 120000 });
    await page.evaluate((t) => { showPage("details"); $("paste").value = t; $("go").click(); }, CV);
    await page.waitForTimeout(1500);
    await page.evaluate(() => { showPage("matches"); renderMatches(); });
    const top = await page.evaluate(() => ({ lead: $("tlead").textContent, view: $("topview").innerText, reload: !!$("topview").querySelector("button") }));
    ok("the top 10 says the postings did not load", /did not load/.test(top.lead) && !/None of the 0/.test(top.lead), top);
    ok("it shows the reason and a reload button", /Could not download/.test(top.view) && top.reload, top);
    await ctx.close();

    console.log("L3. Something fails after the download");
    ({ ctx, page } = await open(browser, null, () => { window.__breakClassify = true; }));
    await page.waitForFunction(() => typeof classify === "function", null, { timeout: 60000 });
    await page.evaluate(() => { const c = classify; window.classify = classify = function () { throw new Error("test failure while preparing"); }; });
    await page.evaluate(() => { SERVER_AT = null; loadServer(); });
    await page.waitForFunction(() => /prepared/i.test((document.getElementById("liveNote") || {}).textContent), null, { timeout: 120000 }).catch(() => {});
    const n3 = await note(page);
    ok("the message says the postings could not be prepared, and shows the error", /could not be prepared on this device \(.*test failure while preparing.*\)/.test(n3), n3);
    ok("it no longer blames the server", !/Could not reach the server/.test(n3), n3);
    await ctx.close();
  } finally { await browser.close(); srv.kill(); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
