/* implied.js - skills that go with a job title, learned live from the postings (improvement #3: inference).
 *
 * Someone who worked as a production coordinator has likely done what production coordinator postings ask for. For a
 * job title on the CV, this finds the postings whose title has the same words, and the skills those postings ask for
 * far more often than postings in general. The page only ASKS about them ("please confirm"); they never count without
 * a tick.
 * Rules, so one employer or one vague word cannot decide:
 *   - each employer counts once (one company posting the same ad 11 times is one vote), and the same ad under many
 *     employer names (a chain's template) counts once too; languages are never suggested
 *   - at least MIN_CO employers; a skill must be asked by >= MIN_SHARE (half) of them, by >= 3 of them, and >= MIN_LIFT times
 *     more often than in postings overall
 *   - if a long title has too few employers, its first word is dropped ("night production coordinator" ->
 *     "production coordinator"), but never down to one vague word ("coordinator", "manager")
 * Works in the page (window.Implied) and in Node (tools/implied_eval.cjs uses this same file).
 */
(function (root) {
  const MIN_CO = 5, MIN_SHARE = 0.5, MIN_LIFT = 3, MAX = 6, TAGS = /^[RKP]s\|/;
  const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const DROP = new Set(("senior sr junior jr intermediate lead principal chief head staff i ii iii iv v 1 2 3 4 level entry part time full " +
    "temporary temp permanent contract casual seasonal bilingual remote hybrid onsite site day days night nights evening evenings weekend " +
    "weekends shift new grad graduate student intern internship coop co op summer fall winter hf fh mf e and et of de du des la le les the " +
    "for in a an to au en with avec").split(" "));
  const VAGUE = new Set(("manager coordinator analyst associate assistant specialist officer advisor consultant representative agent " +
    "clerk administrator director supervisor technician engineer developer worker employee member lead team gestionnaire coordonnateur " +
    "coordonnatrice conseiller conseillere agent agente adjoint adjointe technicien technicienne analyste directeur directrice commis " +
    "preposee prepose employe responsable charge chargee").split(" "));
  /* a language cannot be guessed from a job title */
  const LANG = /^(?:english|french|spanish|german|italian|portuguese|mandarin|cantonese|chinese|arabic|other languages|bilingual.*|.*language.*)$/i;
  const stem = (w) => w.length > 4 ? w.replace(/(?:ies)$/, "y").replace(/(?<!s)s$/, "") : w;
  function words(title) {
    let t = fold(title);
    t = t.split(/\s[-–|\/]\s|\(|\[|:|\s@\s|\sat\s|\schez\s/)[0];
    /* "Coordinator, Production" -> "production coordinator" */
    const c = t.split(",");
    if (c.length === 2 && c[1].trim().split(/\s+/).length <= 2 && VAGUE.has(stem(c[0].trim().split(/\s+/).pop()))) t = c[1] + " " + c[0];
    else t = c[0];
    return t.replace(/[^a-z0-9&+# ]+/g, " ").split(/\s+/).filter((w) => w && !DROP.has(w)).map(stem);
  }
  function index(jobs) {
    const rows = [], overall = new Map();
    for (const j of jobs) {
      const sk = (j.kw || []).filter((k) => TAGS.test(k)).map((k) => k.slice(3));
      if (!sk.length) continue;
      const w = words(j.title);
      if (!w.length) continue;
      const co = fold(j.company || j.id).replace(/[^a-z0-9]+/g, " ").trim();
      rows.push({ w: new Set(w), co, sk: new Set(sk), sig: [...new Set(sk)].sort().join("|") });
      for (const s of new Set(sk)) overall.set(s, (overall.get(s) || 0) + 1);
    }
    return { rows, overall, n: rows.length };
  }
  /* -> {title: the words used, companies, skills:[{n, share, lift}]} or null */
  function suggest(ix, title, opts) {
    let w = words(title);
    const minCo = (opts && opts.minCo) || MIN_CO;
    while (w.length) {
      if (w.length === 1 && VAGUE.has(w[0])) return null;
      const by = new Map(), sigs = new Set();
      for (const r of ix.rows) if (w.every((x) => r.w.has(x))) {
        /* the same ad under many employer names (a chain's or an agency's template) counts once */
        if (!by.has(r.co) && sigs.has(r.sig)) continue;
        sigs.add(r.sig);
        let s = by.get(r.co); if (!s) by.set(r.co, (s = new Set()));
        for (const k of r.sk) s.add(k);
      }
      if (by.size >= minCo) {
        const cnt = new Map();
        for (const s of by.values()) for (const k of s) cnt.set(k, (cnt.get(k) || 0) + 1);
        const out = [];
        for (const [k, m] of cnt) {
          if (LANG.test(k)) continue;
          const share = m / by.size, lift = share / (ix.overall.get(k) / ix.n);
          if (m >= 3 && share >= MIN_SHARE && lift >= MIN_LIFT) out.push({ n: k, share: Math.round(share * 100) / 100, lift: Math.round(lift * 10) / 10 });
        }
        out.sort((a, b) => b.share - a.share || b.lift - a.lift);
        return out.length ? { title: w.join(" "), companies: by.size, skills: out.slice(0, MAX) } : null;
      }
      w = w.slice(1);
    }
    return null;
  }
  const api = { words, index, suggest, MIN_CO, MIN_SHARE, MIN_LIFT };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Implied = api;
})(typeof window !== "undefined" ? window : globalThis);
