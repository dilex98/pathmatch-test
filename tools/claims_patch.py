"""claims_patch.py - puts the applicant's own answers into the page (tools/claims_block.js). Called by add_ai_reader.py.

Gap -> Close or Match, Close -> Match, on each posting's keyword table, with our AI's hint of the CV sentence that may
show it; then the page asks: recalculate the top 10 now, or review the other postings first. The answers change the
score, the card and the table together (one place: the rows every one of them reads), so they never disagree (I-16).
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

CSS = """
.aiask{color:var(--ok)}
.claimbox{margin-top:6px;font-size:12.5px;color:var(--mute)}
.claimbox button,.claimed button{font-size:12px;padding:2px 8px;margin:2px 2px 0 0}
.claimed{margin-top:6px;font-size:12.5px;color:var(--ok)}
.aihint{margin-top:6px;font-size:12.5px;color:var(--mute);font-style:italic}
#claimbar{position:fixed;left:0;right:0;margin:0 auto;bottom:44px;z-index:40;display:flex;gap:10px;align-items:center;flex-wrap:wrap;
  width:max-content;max-width:calc(100% - 32px);box-sizing:border-box;padding:10px 14px;border-radius:10px;
  background:var(--card,#fff);border:1px solid var(--line);box-shadow:0 6px 24px rgba(0,0,0,.18);font-size:14px}
#claimbar[hidden]{display:none}
"""


def apply(site):
    site = Path(site)
    p = site / "index.html"
    t = p.read_text(encoding="utf-8")

    def rep(old, new):
        nonlocal t
        n = t.count(old)
        assert n == 1, f"claims: {n} matches for: {old[:90]}"
        t = t.replace(old, new)

    block = (ROOT / "tools" / "claims_block.js").read_text(encoding="utf-8")
    # the block goes right after the AI block (it uses aiFold, aiLines, AI, AI_NEVER)
    rep("function cvHash(t){", block + "\nfunction cvHash(t){")
    rep("#cmptray{position:fixed;", CSS.strip() + "\n#cmptray{position:fixed;")
    # one CV, one set of answers
    rep("const h=cvHash(t);dropOtherTicks(h);", "const h=cvHash(t);dropOtherTicks(h);claimsFor(h);")
    rep('''$("dclear").onclick=()=>{
  dropOtherTicks(null);CV=null;''', '''$("dclear").onclick=()=>{
  dropOtherTicks(null);claimsFor(null);CV=null;''')
    # the rows the score and the card read: with the answers
    rep("function rowsOf(j){\n  if(j.od&&!j.pasted&&ODIDX&&CV&&DICT)return odRows(j);",
        "function rowsOf(j){\n  const r=rowsOf0(j);\n  if(!r||!claimCount())return r;\n"
        "  if(j._cl&&j._cl.src===r&&j._cl.v===CLAIMS_V)return j._cl.rows;\n"
        "  const rows=withClaims(r);j._cl={src:r,v:CLAIMS_V,rows};return rows;\n}\n"
        "function rowsOf0(j){\n  if(j.od&&!j.pasted&&ODIDX&&CV&&DICT)return odRows(j);")
    # the table reads the same answers
    rep("  const ord={M:0,R:1,G:2};",
        "  /* the applicant's answers (claims_block.js): the same as in the score */\n"
        "  rows.forEach(x=>{const c=claimOf(x.n);if(c&&CLAIM_RANK[c]>CLAIM_RANK[x.st]){x.was=x.st;x.st=c;x.mine=true;}});\n"
        "  const ord={M:0,R:1,G:2};")
    rep("    let onCv,res;\n    if(x.st===\"M\"){",
        "    let onCv,res;\n"
        "    if(x.mine){onCv=`<i>You said ${x.st===\"M\"?\"you have this\":\"you have some of this\"}.</i> <span class=\"note\">Not written on your CV.</span>`;"
        "res=x.st===\"M\"?'<span class=\"pill g\" title=\"Your answer.\">Match</span>':'<span class=\"pill w\" title=\"Your answer. Counts half.\">Close</span>';}\n"
        "    else if(x.st===\"M\"){")
    rep('<td class="q">${onCv}</td><td>${res}</td></tr>', '<td class="q">${onCv}${claimHintHtml(m,x)}</td><td>${res}${claimCell(j,x)}</td></tr>')
    rep("const nearHtml=near.map(x=>`<div class=\"pair\">post “${esc(x.n)}” <i>≈ CV</i> ${x.links.map(",
        "const nearHtml=near.map(x=>x.mine?`<div class=\"pair\">post “${esc(x.n)}” <i>· you said you have some of this</i></div>`:`<div class=\"pair\">post “${esc(x.n)}” <i>≈ CV</i> ${x.links.map(")
    p.write_text(t, encoding="utf-8")
