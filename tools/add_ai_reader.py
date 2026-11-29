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
    shutil.copy(ROOT / "tools" / "reader.js", site / "reader.js")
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

    # the AI block sits between the CV and the person's own items
    rep('''  const e=withExtras(t);
  return {raw:e.raw,base:t,extrasAt:e.at,xspans:e.spans,xsig:xSig(),lv:JobMeta.cvLevel(dated,new Date()),py:null,ix:null};''',
        '''  const ai=aiBlock(t);
  const e=withExtras(ai.text);
  return {raw:e.raw,base:t,aiAt:ai.at,ai:ai.found,aiAsk:ai.ask,extrasAt:e.at,xspans:e.spans,xsig:xSig(),lv:JobMeta.cvLevel(dated,new Date()),py:null,ix:null};''')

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

/* ---------- The AI skill reader (tools/train_reader.py, tools/reader.js) ----------
   Our own small model, trained on public job postings labelled by Gemini (2 of 3 votes agreeing). It reads the
   CV's own lines here, in the browser: nothing is sent anywhere. STRICT finds count (98% right when a person
   checked 103 of them); BOLD finds are only asked about (94% right on 159). */
let AI={strict:null,bold:null};
const AI_CACHE=new Map();
/* parts of a CV the reader does not read: who the person is, what they studied or hold (other parts score
   those), languages, and the parts that are not work (hobbies, prizes, references) */
const AI_SKIP=new Set(["education","formation","academic background","formation academique","etudes","scolarite",
  "parcours academique","certifications","certificats","certificates","licenses","licences","formations complementaires",
  "languages","langues","publications","interests","interest","hobbies","hobby","interets","interet","centres d'interet",
  "centre d'interet","loisirs","activites","activities","patents and activities","personal interests","awards","award",
  "achievements","honours","honors","distinctions","prix et distinctions","prix","scholarships","bourses","references",
  "reference","extracurricular activities","activites parascolaires"]);
function aiLines(base){
  const fold=s=>Reader.fold(s).replace(/ +/g," ");
  const heads=new Set((CV_HEADINGS||[]).map(fold));
  const out=[];let sec=null;
  for(const raw of String(base).split("\n")){
    const line=raw.replace(/^[\s•\-*·▪●◦–—>]+/,"").trim();
    if(!line)continue;
    const f=fold(line.replace(/[:\s]+$/,""));
    if(heads.has(f)){sec=f;continue;}
    if(sec===null||AI_SKIP.has(sec))continue;                       /* the top of the CV: name and contact */
    if(/@|https?:\/\/|www\.|\d{3}[-. ]\d{3}[-. ]\d{4}/.test(line))continue;
    if(line.split(/\s+/).length<3)continue;
    out.push(line);
  }
  return out;
}
/* a skill is only named if the matcher reads that very name back as it (as for Part 2) */
const AI_READS=new Map();
function aiReadsBack(n){if(!AI_READS.has(n))AI_READS.set(n,!!DICT&&Object.prototype.hasOwnProperty.call(DICT.findCv("SKILLS\n"+n),n));return AI_READS.get(n);}
function aiBlock(base){
  const none={text:base,at:-1,found:{},ask:{}};
  if(!AI.strict||!DICT||typeof Reader==="undefined")return none;
  if(AI_CACHE.has(base))return AI_CACHE.get(base);
  const have=new Set(Object.keys(DICT.findCv(base)));
  const found={},ask={};
  for(const line of aiLines(base)){
    for(const s of AI.strict.read(line))if(!have.has(s.n)&&!found[s.n]&&aiReadsBack(s.n))found[s.n]={line,clues:s.clues,p:s.p};
    if(AI.bold)for(const s of AI.bold.read(line))if(!have.has(s.n)&&!found[s.n]&&!ask[s.n]&&aiReadsBack(s.n))ask[s.n]={line,clues:s.clues,p:s.p};
  }
  for(const n in found)delete ask[n];
  const names=Object.keys(found);
  const out=names.length?{text:base+"\n\nSKILLS\n"+names.join("\n"),at:base.length+2,found,ask}:{text:base,at:-1,found,ask};
  AI_CACHE.set(base,out);
  return out;
}
/* the box on "How we read your CV": what the AI found, and what it asks about */
function aiPanel(){
  if(!CV||!AI.strict)return "";
  const q=s=>"“"+esc(s.slice(0,110))+(s.length>110?"…":"")+"”";
  const found=Object.entries(CV.ai||{});
  const mine=XTRA.filter(x=>x.k==="conf").map(x=>x.t);
  const ask=Object.entries(CV.aiAsk||{});
  const shown=new Set(ask.map(([n])=>n));
  const rows=ask.concat(mine.filter(n=>!shown.has(n)).map(n=>[n,null]));
  let h=`<h3 style="margin:14px 0 4px">Skills our AI found in your own words</h3>`;
  h+=found.length?`<p class="note">Read on your device by our own AI, trained on 20,000 job-posting sentences. These count like skills you wrote; each one shows the line it came from.</p><ul style="margin:6px 0">${found.map(([n,f])=>`<li><b>${esc(n)}</b> <span class="note">· in ${q(f.line)}</span></li>`).join("")}</ul>`
    :`<p class="note">The AI found no skill in your lines that the dictionary had not already found.</p>`;
  if(rows.length)h+=`<h3 style="margin:12px 0 4px">Does your CV show these? Please confirm</h3><p class="note">The AI is less sure about these. They do not count unless you tick them.</p><ul class="inferlist" style="list-style:none;padding-left:0;margin:6px 0">${rows.map(([n,f])=>`<li><label style="font-weight:400"><input type="checkbox" data-ai="${esc(n)}"${mine.includes(n)?" checked":""}> <b>${esc(n)}</b> <span class="note">· ${f?"from "+q(f.line):"you confirmed it earlier"}</span></label></li>`).join("")}</ul>`;
  return h;
}
document.addEventListener("change",e=>{
  const box=e.target&&e.target.closest&&e.target.closest("input[data-ai]");
  if(!box||!CV)return;
  const n=box.getAttribute("data-ai");
  const at=XTRA.findIndex(x=>x.k==="conf"&&x.t===n);
  if(box.checked&&at<0){if(XTRA.length>=XMAX){box.checked=false;alert("You already have "+XMAX+" items under Profile extras. Remove one to add another.");return;}XTRA.push({k:"conf",t:xClean(n,80),w:"",y:""});}
  else if(!box.checked&&at>=0)XTRA.splice(at,1);
  else return;
  saveExtras();applyExtras();
});''')

    # labels: on the CV marks, on each posting's skill rows, and in the skills list
    rep('(xBy(cv[n])?" · added by you"', '(xBy(cv[n])||xAI(cv[n])?" · "+xWho(cv[n],n)')
    rep('(xBy(c)?` <i class="note">· added by you</i>`', '(xBy(c)||xAI(c)?` <i class="note">· ${esc(xWho(c,x.n))}</i>`')
    rep('const s=xBy(h)?"Added by you":', 'const s=xAI(h)?"Found by our AI in your own words":xConf(h)?"You confirmed":xBy(h)?"Added by you":')
    rep("Every skill below is written in your CV text or in an item you added under Profile extras (marked “added by you”); nothing is inferred.",
        "Every skill below is written in your CV text, found by our AI in one of your own lines (each shows its line), in an item you added under Profile extras (“added by you”), or a suggestion you ticked (“you confirmed”). The AI runs on your device.")

    # the box, on "How we read your CV"
    rep('${cvCheck()}<p class="note" style="margin:8px 0 0">The stage decides which postings come first.',
        '${cvCheck()}${aiPanel()}<p class="note" style="margin:8px 0 0">The stage decides which postings come first.')

    # load the two readers after the dictionary; read the CV again when they arrive
    rep('    try{const rc=await fetch("credentials.json");',
        '''    try{const [rs,rb]=await Promise.all([fetch("reader_strict.json"),fetch("reader_bold.json")]);
      if(rs.ok&&typeof Reader!=="undefined"){AI.strict=Reader.load(await rs.json());if(rb.ok)AI.bold=Reader.load(await rb.json());if(CV)applyExtras();}}catch(e){AI={strict:null,bold:null};}
    try{const rc=await fetch("credentials.json");''')

    t = t.replace("FROZEN TEST COPY · I-24: GAPS THAT ARE NOT SKILLS", "FROZEN TEST COPY · AI SKILL READER")
    p.write_text(t, encoding="utf-8")
    print("AI reader added to", site)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "ai-after")
