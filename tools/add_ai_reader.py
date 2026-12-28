"""add_ai_reader.py - puts the AI skill reader into a copy of the site (test repo only).

Usage: python3 tools/add_ai_reader.py <site folder>
Copies tools/reader.js and the two trained readers into the folder and changes its index.html so that:
  1. after a CV is read, the two readers read its own lines, here in the browser
     (work, projects, skills and summary only: never the name and contact lines, education, certificates,
     languages, hobbies, prizes or references);
  2. a skill the STRICT reader finds, that the dictionary did not, counts like a written skill and says
     "AI-found in: <the CV line>" (98% right in the human check, answer_key/RESULTS.md);
  3. a skill only the BOLD reader finds is asked about with a tick box (94% right): it counts only once
     ticked, and then says "you confirmed";
  4. nothing leaves the browser.
Every change is an exact text replacement that must match once, so a changed page makes this fail loudly.
"""
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main(site):
    site = Path(site)
    shutil.copy(ROOT / "tools" / "reader.js", site / "reader.js")   # the site folder must be a fresh copy of gaps-after
    shutil.copy(ROOT / "reader-strict" / "skill_reader.json", site / "reader_strict.json")
    shutil.copy(ROOT / "reader-bold" / "skill_reader.json", site / "reader_bold.json")
    p = site / "index.html"
    t = p.read_text(encoding="utf-8")

    def rep(old, new):
        nonlocal t
        n = t.count(old)
        assert n == 1, f"{n} matches for: {old[:90]}"
        t = t.replace(old, new)

    rep('<script src="matcher.js"></script>\n', '<script src="matcher.js"></script>\n<script src="reader.js"></script>\n')

    # a ticked suggestion is a profile extra of its own kind (as in infer-after, Part 2)
    rep('["course","Course or training","CERTIFICATES"]];',
        '["course","Course or training","CERTIFICATES"],["conf","Skill you confirmed","SKILLS"]];')

    # a ticked suggestion keeps its name and the fingerprint of its CV when the page loads them again
    rep('''.map(x=>({k:x.k,t:xClean(x.t,80),w:xClean(x.w,60),y:/^\\d{4}$/.test(x.y||"")?x.y:""}));}catch(e){XTRA=[];}''',
        '''.map(x=>Object.assign({k:x.k,t:xClean(x.t,80),w:xClean(x.w,60),y:/^\\d{4}$/.test(x.y||"")?x.y:""},x.k==="conf"?{n:xClean(x.n||x.t,80),cv:typeof x.cv==="string"?x.cv:""}:{}));}catch(e){XTRA=[];}''')
    rep('DICT=Matcher.engine(dj);', 'DICT=Matcher.engine(dj);AI_ALIAS=new Map((dj.skills||[]).map(s=>[s.n,s.a||[]]));')
    rep('''$("dclear").onclick=()=>{
  CV=null;''', '''$("dclear").onclick=()=>{
  dropOtherTicks(null);CV=null;''')

    # the AI block sits between the CV and the person's own items
    rep('''  const e=withExtras(t);
  return {raw:e.raw,base:t,extrasAt:e.at,xspans:e.spans,xsig:xSig(),lv:JobMeta.cvLevel(dated,new Date()),py:null,ix:null};''',
        '''  const h=cvHash(t);dropOtherTicks(h);
  const ai=aiBlock(t);
  const e=withExtras(ai.text);
  return {raw:e.raw,base:t,h,aiAt:ai.at,ai:ai.found,aiAsk:ai.ask,extrasAt:e.at,xspans:e.spans,xsig:xSig(),lv:JobMeta.cvLevel(dated,new Date()),py:null,ix:null};''')

    rep('''const xBy=h=>!!CV&&CV.extrasAt>=0&&h&&h.first>=CV.extrasAt;''',
        r'''const xBy=h=>!!CV&&CV.extrasAt>=0&&h&&h.first>=CV.extrasAt;
/* did this skill come from the AI reader (the block between the CV and the person's items)? */
const xAI=h=>!!CV&&CV.aiAt>=0&&h&&h.first>=CV.aiAt&&(CV.extrasAt<0||h.first<CV.extrasAt);
const xConf=h=>xBy(h)&&(CV.xspans||[]).some(s=>h.first>=s.a&&h.first<s.b&&XTRA[s.i]&&XTRA[s.i].k==="conf");
/* how a skill that is not plainly in the CV text is labelled */
function xWho(h,n){
  if(xAI(h)){const f=CV.ai&&CV.ai[n];return f?"AI-found in: “"+f.line.slice(0,90)+(f.line.length>90?"…":"")+"”":"AI-found";}
  return xConf(h)?"you confirmed":"added by you";
}

''' + (ROOT / "tools" / "ai_reader_block.js").read_text(encoding="utf-8"))

    # labels: on the CV marks, on each posting's skill rows, and in the skills list
    rep('(xBy(cv[n])?" · added by you"', '(xBy(cv[n])||xAI(cv[n])?" · "+xWho(cv[n],n)')
    rep('(xBy(c)?` <i class="note">· added by you</i>`', '(xBy(c)||xAI(c)?` <i class="note">· ${esc(xWho(c,x.n))}</i>`')
    rep('const s=xBy(h)?"Added by you":', 'const s=xAI(h)?"Found by our AI in your own words":xConf(h)?"You confirmed":xBy(h)?"Added by you":')
    rep("Every skill below is written in your CV text or in an item you added under Profile extras (marked “added by you”); nothing is inferred.",
        "Every skill below is written in your CV text, found by our AI in one of your own lines (each shows its line), in an item you added under Profile extras (“added by you”), or a suggestion you ticked (“you confirmed”). The AI runs on your device.")

    # the box, on "How we read your CV"
    rep('${cvCheck()}<p class="note" style="margin:8px 0 0">The stage decides which postings come first.',
        '${cvCheck()}${aiPanel()}<p class="note" style="margin:8px 0 0">The stage decides which postings come first.')

    # the AI box says how many of the top 10 jobs ask for each skill: drawn again once the jobs are scored
    rep('else{SCORING="";RES=out;SCORED_FOR=CV;render();}', 'else{SCORING="";RES=out;SCORED_FOR=CV;render();paintAiPanel();}')

    # load the two readers after the dictionary; read the CV again when they arrive
    rep('    try{const rc=await fetch("credentials.json");',
        '''    try{const [rs,rb]=await Promise.all([fetch("reader_strict.json"),fetch("reader_bold.json")]);
      if(rs.ok&&typeof Reader!=="undefined"){AI.strict=Reader.load(await rs.json());if(rb.ok)AI.bold=Reader.load(await rb.json());if(CV)applyExtras();}}catch(e){AI={strict:null,bold:null};}
    try{const rc=await fetch("credentials.json");''')

    t = t.replace("FROZEN TEST COPY · I-24: GAPS THAT ARE NOT SKILLS", "FROZEN TEST COPY · AI SKILL READER")
    p.write_text(t, encoding="utf-8")
    # A4: e-mail addresses, half sentences and the company part of a posting (tools/posting_noise.py)
    sys.path.insert(0, str(ROOT / "tools"))
    import posting_noise
    posting_noise.apply(site)
    # B: the AI reads the postings too (tools/posting_ai.py); then run tools/ai_postings.cjs on the folder
    import posting_ai
    posting_ai.apply(site)
    # the applicant's own answers on the keyword table, and the recalculate prompt (tools/claims_patch.py)
    import claims_patch
    claims_patch.apply(site)
    # "ll bring": contractions, "What you'll bring" headings, title words on the card (tools/heading_fix.py)
    import heading_fix
    heading_fix.apply(site)
    # a specific skill and its broad family are Close, both ways (tools/family_links.py)
    import family_links
    family_links.apply(site)
    # education, certificates and courses: draft credential entries for the test copy (tools/credential_drafts.py)
    import credential_drafts
    credential_drafts.apply(site)
    # words the dictionary reads in the wrong sense (tools/sense_guard.py), on CVs and postings
    import sense_guard
    sense_guard.apply(site)
    # skills that go with the person's job titles, learned from the postings (tools/implied.js)
    import implied_patch
    implied_patch.apply(site)
    # the meaning model, working together with the word readers (tools/meaning_patch.py; needs meaning-site/)
    import meaning_patch
    meaning_patch.apply(site)
    # field of study in the education part, and the 60/30/10 weights (then run tools/study_build.cjs on the folder)
    import study_patch
    study_patch.apply(site)
    # the years of experience asked (then run tools/years_build.cjs on the folder)
    import years_patch
    years_patch.apply(site)
    # Gemini's checks of the postings (then run tools/posting_check_apply.cjs on the folder)
    import checks_patch
    checks_patch.apply(site)
    print("AI reader added to", site)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "ai-after")
