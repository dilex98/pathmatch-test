/* ---------- The applicant's own answers (tools/claims_block.js, put in the page by tools/add_ai_reader.py) ----------
   On a posting's keyword table, the applicant can say "I have this" for a Gap or a Close keyword: Gap -> Close ("some of
   it") or Match ("yes"), Close -> Match. Our AI points to the CV sentence that may show it, when it sees one.
   - An answer counts in every posting that asks for the same keyword (a skill you have, you have everywhere).
   - It is marked "you said" wherever it shows, never passed off as written on the CV.
   - It belongs to this CV (fingerprint), like a ticked AI suggestion; another CV starts with none.
   - Nothing changes until the applicant chooses to recalculate: after the first answer the page asks whether to
     recalculate the top 10 now, or to go through the other postings first and recalculate once.
   - Stored on this device only. */
let CLAIMS={cv:null,on:{},pending:{}},CLAIMS_V=0,CLAIM_LATER=false;
/* kept per CV fingerprint, so a CV opened again finds its answers and another CV starts with none (the last 5 CVs) */
let CLAIM_STORE={};
try{const c=JSON.parse(localStorage.getItem("pm_claims")||"null");if(c&&c.by&&typeof c.by==="object")CLAIM_STORE=c.by;}catch(e){}
const CLAIM_RANK={G:0,R:1,M:2};
const claimKey=n=>aiFold(String(n||""));
function saveClaims(){
  if(CLAIMS.cv){if(Object.keys(CLAIMS.on).length)CLAIM_STORE[CLAIMS.cv]={on:CLAIMS.on,at:Date.now()};else delete CLAIM_STORE[CLAIMS.cv];}
  const keep=Object.entries(CLAIM_STORE).sort((a,b)=>b[1].at-a[1].at).slice(0,5);CLAIM_STORE=Object.fromEntries(keep);
  try{localStorage.setItem("pm_claims",JSON.stringify({by:CLAIM_STORE}));}catch(e){}
}
/* the answers of the CV being read; "Remove my CV" removes that CV's answers too (h = null) */
function claimsFor(h){
  if(CLAIMS.cv===h&&h)return;
  if(!h&&CLAIMS.cv){delete CLAIM_STORE[CLAIMS.cv];}
  const s=h&&CLAIM_STORE[h];
  CLAIMS={cv:h,on:s&&s.on&&typeof s.on==="object"?s.on:{},pending:{}};CLAIM_LATER=false;CLAIMS_V++;saveClaims();updateClaimBar();
}
const claimOf=n=>{const c=CLAIMS.on[claimKey(n)];return c&&CLAIM_RANK[c.st]!=null?c.st:null;};
const claimCount=()=>Object.keys(CLAIMS.on).length;
const pendingCount=()=>Object.keys(CLAIMS.pending).length;
/* the posting's keywords with the applicant's answers: only ever upwards (a Match is never turned into a Gap) */
function withClaims(rows){
  if(!rows||!claimCount())return rows;
  return rows.map(x=>{const c=claimOf(x.n);return c&&CLAIM_RANK[c]>CLAIM_RANK[x.st]?Object.assign({},x,{st:c,mine:true,was:x.st}):x;});
}
/* The hint: the CV sentence that may show a keyword. Our AI's, when it already asked about that very skill, or when the
   posting's sentence and a CV sentence share a skill the bold reader sees in both (0.6 or more; the surest CV sentence;
   for a dictionary skill, only that skill). A skill the posting already counts as a Match is too broad to be a reason
   ("Inventory control" for "accurate records"). Otherwise a plain one: a CV sentence with the phrase's main word. */
const AI_HINT_P=0.6;
let AI_CVSK=null;
function cvSentenceSkills(){
  if(AI_CVSK&&AI_CVSK.cv===CV)return AI_CVSK.list;
  const list=(AI.bold&&CV)?aiLines(CV.base).map(l=>({l,sk:new Map(AI.bold.scores(l).filter(x=>x.p>=AI_HINT_P&&!AI_NEVER.has(x.n)).map(x=>[x.n,x.p]))})):[];
  AI_CVSK={cv:CV,list};
  return list;
}
function sentenceAt(text,sp){
  if(!sp)return "";
  let a=sp[0],b=sp[1];
  while(a>0&&!/[.!?;\n\u2022]/.test(text[a-1]))a--;
  while(b<text.length&&!/[.!?;\n]/.test(text[b]))b++;
  return text.slice(a,b+1).replace(/\s+/g," ").trim();
}
/* words too common to point to anything ("skills", "experience", "ability") */
const HINT_WEAK=new Set("skills skill experience ability abilities knowledge strong excellent including various other related information requirements activities details".split(" "));
function claimHint(m,x){
  if(!CV||x.mine||x.st==="M")return null;
  const ask=(CV.aiAsk||{})[x.n];
  if(ask)return {kind:"ai",skill:x.n,line:ask.line};
  const cvs=cvSentenceSkills();
  /* 1. our AI: the posting's sentence and a CV sentence share a skill; for a dictionary skill, that very skill */
  if(AI.bold){
    const s=sentenceAt(m.text,x.e.spans&&x.e.spans[0]);
    if(s&&s.split(/\s+/).length>=4){
      const matched=new Set(m.rows.filter(r=>r.st==="M").map(r=>r.n));
      const here=AI.bold.scores(s).filter(y=>y.p>=AI_HINT_P&&!matched.has(y.n)&&!AI_NEVER.has(y.n)&&(x.kind!=="skill"||y.n===x.n)).sort((p,q)=>q.p-p.p);
      for(const y of here){
        let best=null;
        for(const c of cvs){const p=c.sk.get(y.n);if(p&&(!best||p>best.p))best={p,l:c.l};}
        if(best)return {kind:"ai",skill:y.n,line:best.l};
      }
    }
  }
  /* 2. the same main word: a phrase's last word, by its first 5 letters ("transportation costs" -> "shipping costs") */
  if(x.kind==="term"){
    /* the last word only (the thing named); a common one gives no hint ("tracking information": none, rather than
       "kept projects on track") */
    const w=aiFold(x.n).split(" ").pop();
    if(w&&w.length>=5&&!HINT_WEAK.has(w)){
      const re=new RegExp("\\b"+w.slice(0,5));
      const c=aiLines(CV.base,2).map(l=>({l})).find(c=>re.test(aiFold(c.l)));   /* short bullets too (three words: "Calculated freight costs.") */
      if(c)return {kind:"word",word:w,line:c.l};
    }
  }
  return null;
}
/* the controls in the Result column of the keyword table */
function claimCell(j,x){
  const k=claimKey(x.n),p=CLAIMS.pending[k],pk=esc(jkey(j)),n=esc(x.n);
  const lab=st=>st==="M"?"you have this (Match)":st==="R"?"you have some of this (Close)":"back to what your CV shows";
  if(p)return `<div class="claimed">Your answer: ${lab(p.st)} · counts when you recalculate <button class="lnk" data-claim="undo" data-cn="${n}" data-pk="${pk}">Undo</button></div>`;
  if(x.mine)return `<div class="claimed">You said ${x.st==="M"?"you have this":"you have some of this"} <button class="lnk" data-claim="" data-cn="${n}" data-pk="${pk}">Remove</button></div>`;
  if(x.st==="G")return `<div class="claimbox">Do you have this? <button data-claim="R" data-cn="${n}" data-pk="${pk}">Some of it → Close</button> <button data-claim="M" data-cn="${n}" data-pk="${pk}">Yes → Match</button></div>`;
  if(x.st==="R")return `<div class="claimbox"><button data-claim="M" data-cn="${n}" data-pk="${pk}">I have this fully → Match</button></div>`;
  return "";
}
function claimHintHtml(m,x){
  /* Gap rows only: a Close row already shows the CV line it is close to */
  if(x.st!=="G")return "";
  const h=claimHint(m,x);
  if(!h)return "";
  const q=`“${esc(h.line.slice(0,120))}${h.line.length>120?"…":""}”`;
  return h.kind==="ai"?`<div class="aihint">Our AI: your CV may show this (${esc(h.skill)}): ${q}</div>`:`<div class="aihint">Your CV mentions: ${q}</div>`;
}
/* the bar that asks when to recalculate */
function updateClaimBar(){
  let bar=document.getElementById("claimbar");
  const n=pendingCount();
  if(!bar){if(!n)return;bar=document.createElement("div");bar.id="claimbar";bar.setAttribute("role","region");bar.setAttribute("aria-label","Your answers");document.body.appendChild(bar);}
  if(!n){bar.hidden=true;return;}
  bar.hidden=false;
  const what=n+" keyword"+(n>1?"s":"");
  bar.innerHTML=CLAIM_LATER
    ?`<span><b>${what} changed</b>, waiting.</span><button class="primary" data-claimgo="now">Recalculate my top 10</button>`
    :`<span><b>You changed ${what}.</b> Your answers count in every posting that asks for the same keyword.</span>`+
     `<button class="primary" data-claimgo="now">Recalculate my top 10 now</button><button data-claimgo="later">Review the rest of my top 10 first</button>`;
}
function recalcClaims(){
  for(const [k,p] of Object.entries(CLAIMS.pending)){if(p.st)CLAIMS.on[k]={st:p.st,n:p.n};else delete CLAIMS.on[k];}
  CLAIMS.pending={};CLAIM_LATER=false;CLAIMS_V++;saveClaims();updateClaimBar();
  applyExtras();
  const s=$("status");if(s)s.textContent="Top 10 recalculated with your answers ("+claimCount()+" keyword"+(claimCount()===1?"":"s")+").";
}
document.addEventListener("click",e=>{
  const g=e.target.closest&&e.target.closest("[data-claimgo]");
  if(g){if(g.dataset.claimgo==="now")recalcClaims();else{CLAIM_LATER=true;updateClaimBar();}return;}
  const b=e.target.closest&&e.target.closest("[data-claim]");
  if(!b||!CV)return;
  e.preventDefault();
  const n=b.dataset.cn,k=claimKey(n),st=b.dataset.claim;
  if(st==="undo")delete CLAIMS.pending[k];
  else{
    const now=CLAIMS.on[k]?CLAIMS.on[k].st:"";
    if(st===now)delete CLAIMS.pending[k];else CLAIMS.pending[k]={st,n};
  }
  updateClaimBar();
  const j=JOBS.find(x=>jkey(x)===b.dataset.pk);
  if(j)refreshKeepPlace(j,n,b);
});
/* Dilex, Dec 27: "when I click that I have some of it, it takes me to the top of the list; I want to continue where
   I left off". Answering rebuilds the posting's table, and its scroll box (.mapscroll) started again at the top.
   So: remember how far every scroll box in the card was scrolled and where the answered keyword's row sat on the
   screen, rebuild, then put both back, so the row stays under the finger and the next keyword is right below it. */
function refreshKeepPlace(j,n,btn){
  const card=btn.closest("details.job")||cardEl(jkey(j));
  if(!card){refreshSlot(j);return;}
  const boxes=sel=>[...card.querySelectorAll(".mapscroll,.hl,.kw")];
  const was=boxes().map(x=>x.scrollTop);
  const row=btn.closest("tr")||btn.closest(".claimbox,.claimed")||btn;
  const y=row.getBoundingClientRect().top;
  refreshSlot(j);
  boxes().forEach((x,i)=>{if(was[i]!==undefined)x.scrollTop=was[i];});
  const again=[...card.querySelectorAll("[data-cn]")].find(x=>x.dataset.cn===n);
  const row2=again&&(again.closest("tr")||again.closest(".claimbox,.claimed")||again);
  if(!row2)return;
  const d=row2.getBoundingClientRect().top-y;
  if(Math.abs(d)<1)return;
  const box=row2.closest(".mapscroll");
  if(box)box.scrollTop+=d;else window.scrollBy(0,d);
}
