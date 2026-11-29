/* ---------- The AI skill reader (tools/train_reader.py, tools/reader.js) ----------
   Our own small model, trained on public job postings labelled by Gemini (2 of 3 votes agreeing). It reads the
   CV's own sentences here, in the browser: nothing is sent anywhere. STRICT finds count; BOLD finds are only asked
   about. This block is put into the page by tools/add_ai_reader.py. */
let AI={strict:null,bold:null};
const AI_CACHE=new Map();
/* parts of a CV the reader does not read: who the person is, what they studied or hold (other parts score
   those), languages, and the parts that are not work (hobbies, prizes, references) */
const AI_SKIP=new Set(["education","formation","academic background","formation academique","etudes","scolarite",
  "parcours academique","certifications","certificats","certificates","licenses","licences","formations complementaires",
  "languages","langues","publications","interests","interest","hobbies","hobby","interets","interet","centres d'interet",
  "centre d'interet","loisirs","activites","activities","patents and activities","personal interests","awards","award",
  "achievements","honours","honors","distinctions","prix et distinctions","prix","scholarships","bourses","references",
  "reference","extracurricular activities","activites parascolaires","awards & recognition","awards and recognition"]);
/* A PDF breaks a sentence over several lines, and a CV is full of lines that are not sentences: job titles,
   employers, places, dates, headings. The reader was taught on whole sentences, so it reads whole sentences only:
   a wrapped line is joined back to the one before it, and the others are left out. (A sample CV: a "Present" in a date line
   was read as "Executive presentations"; another: the second half of a broken sentence alone as a skill.) */
const AI_CONNECT=/(?:[,\-–(&/]|\b(?:and|or|of|the|to|for|with|in|on|at|by|as|a|an|et|ou|de|des|du|la|le|les|au|aux|pour|avec|en|sur|dans|par|une|un|ainsi|afin))$/i;
const AI_SMALL=new Set(["and","or","of","the","to","for","with","in","on","at","by","a","an","et","ou","de","des","du","la","le","les","au","aux","en","d","l","&","-","–","—","|","/"]);
const AI_MONTH=/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|janv|f[eé]v|avr|mai|juin|juil|ao[uû]t|d[eé]c)[a-zéû]*\.?(?=\s|$|[\s\d,.\-–])/gi;
const AI_NOW=/\b(?:present|current|now|today|ongoing|aujourd['’]hui|pr[eé]sent|actuel|en cours)\b/i;
function aiHeader(line){
  const words=line.split(/\s+/).filter(w=>/[A-Za-zÀ-ÿ]/.test(w));
  if(!words.length)return true;
  const ends=/[.!?;]$/.test(line);
  /* a date makes a short line a header ("Maintenance Planner  March 2024-Present", "02/2022 - Present, Pune") */
  const dated=/\b(?:19|20)\d\d\b|\b\d{1,2}\/(?:19|20)?\d\d\b/.test(line)||AI_NOW.test(line);
  const rest=line.replace(AI_MONTH," ").replace(new RegExp(AI_NOW.source,"gi")," ").replace(/[\d\/\-–—.,|()]+/g," ");
  const restWords=rest.split(/\s+/).filter(w=>/[A-Za-zÀ-ÿ]/.test(w));
  if(dated&&!ends&&restWords.length<=8)return true;
  /* a heading in capitals ("ÉCHANGE UNIVERSITAIRE EN ALLEMAGNE") */
  const letters=line.replace(/[^A-Za-zÀ-ÿ]/g,"");
  if(letters.length>=4&&letters===letters.toUpperCase())return true;
  /* a title, an employer or a place: every word starts with a capital ("Supply Chain Coordinator", "Northfield Plastics Inc., Laval, QC") */
  const big=words.filter(w=>!AI_SMALL.has(w.toLowerCase().replace(/[^a-zà-ÿ&\-–—|/]/g,"")));
  if(!ends&&big.length&&big.length<=8&&big.every(w=>/^[^A-Za-zÀ-ÿ]*[A-ZÀ-Þ0-9]/.test(w)))return true;
  return false;
}
function aiLines(base,minWords){
  const fold=s=>Reader.fold(s).replace(/ +/g," ").trim();
  const heads=new Set((CV_HEADINGS||[]).map(fold));
  const BUL=/^[\s•\-*·▪●◦–—>➢✓✔]+/;
  const out=[];let sec=null,cur=null;
  const push=()=>{if(cur!==null&&sec!==null&&!AI_SKIP.has(sec))out.push(cur);cur=null;};
  for(const raw of String(base).split("\n")){
    const bullet=BUL.test(raw);
    const line=raw.replace(BUL,"").replace(/\s+/g," ").trim();
    if(!line){push();continue;}
    const f=fold(line.replace(/[:\s]+$/,""));
    if(heads.has(f)){push();sec=f;continue;}
    /* the next line of a sentence the PDF broke: it starts small, or the line before ends on a joining word */
    if(cur!==null&&!bullet&&!/[.!?;:]$/.test(cur)&&(/^[a-zà-ÿ(,&]/.test(line)||AI_CONNECT.test(cur))){cur+=" "+line;continue;}
    push();
    if(aiHeader(line))continue;
    cur=line;
  }
  push();
  return out.filter(l=>!/@|https?:\/\/|www\.|\d{3}[-. ]\d{3}[-. ]\d{4}/.test(l)&&l.split(/\s+/).length>=(minWords||4)&&!aiHeader(l));
}
/* A skill's own name is not always one of the words the dictionary finds it by ("Phone handling" is found by
   "answering phones"). The AI's find is written with a word the dictionary reads back as that skill and only that
   skill, never with a guessed neighbour; if there is none, the find is dropped. */
/* "Networking" means computer networks in the dictionary, but Gemini labelled "professional networking" with it, so
   the reader learned the other meaning ("Developed networks in the business community"). It is never named. */
const AI_NEVER=new Set(["Networking"]);
let AI_ALIAS=new Map();
const AI_WRITE=new Map();
/* -> {t: the text to write, also: other skills that text reads as}. Exactly that skill is best; a text that also
   reads as other skills is only used on a CV that already has them (see aiOk), so it never adds one by accident. */
function aiWrite(n){
  if(AI_WRITE.has(n))return AI_WRITE.get(n);
  let best=null;
  if(DICT){
    const look=s=>{const k=Object.keys(DICT.findCv("SKILLS\n"+s));return k.includes(n)?{t:s,also:k.filter(x=>x!==n)}:null;};
    for(const s of [n].concat((AI_ALIAS.get(n)||[]).filter(a=>a.length>=4))){const r=look(s);if(r&&(!best||r.also.length<best.also.length))best=r;if(best&&!best.also.length)break;}
  }
  AI_WRITE.set(n,best);
  return best;
}
/* the extra skills are allowed only if the CV has them already, or the sentence itself shows their words
   ("Coordinate with suppliers..." shows "Coordinating") */
const aiShows=(x,line)=>{const s=" "+aiFold(line)+" ";const ws=aiFold(x).split(" ").filter(w=>w.length>=4);return ws.length>0&&ws.every(w=>s.includes(" "+w.slice(0,5)));};
const aiOk=(n,have,line)=>{const w=aiWrite(n);return !!w&&w.also.every(x=>have.has(x)||aiShows(x,line));};
/* The AI only adds what the dictionary missed, and never echoes it: a find whose name holds a skill the dictionary
   already read in the same sentence ("Problem-solving methodologies" next to "problem solving") is the same words
   read twice, not a new skill. */
const aiFold=s=>Reader.fold(s).replace(/ +/g," ").trim();
function aiEcho(n,line){
  const fn=" "+aiFold(n)+" ";
  /* only a name of two words or more: "Logistics coordination" is more than "Logistics" */
  const here=Object.keys(DICT.findCv("SKILLS\n"+line)).filter(k=>k!==n);
  if(here.some(k=>aiFold(k).includes(" ")&&fn.includes(" "+aiFold(k)+" ")))return true;
  /* nor the same idea under another name: every word stem of its name is in a skill the dictionary read in the same
     sentence ("Work organization" next to "Organizational skills"); "Workflow automation" next to "Automation" stays */
  const stems=x=>aiFold(x).split(" ").filter(w=>w.length>=6).map(w=>w.slice(0,6));
  const mine=stems(n);
  return mine.length>0&&here.some(k=>{const ks=stems(k);return mine.every(s=>ks.includes(s));});
}
function aiBlock(base){
  const none={text:base,at:-1,found:{},ask:{}};
  if(!AI.strict||!DICT||typeof Reader==="undefined")return none;
  if(AI_CACHE.has(base))return AI_CACHE.get(base);
  const have=new Set(Object.keys(DICT.findCv(base)));
  const found={},ask={};
  for(const line of aiLines(base)){
    for(const s of AI.strict.read(line))if(!AI_NEVER.has(s.n)&&!have.has(s.n)&&!found[s.n]&&aiOk(s.n,have,line)&&!aiEcho(s.n,line))found[s.n]={line,clues:s.clues,p:s.p,w:aiWrite(s.n).t};
    if(AI.bold)for(const s of AI.bold.read(line))if(!AI_NEVER.has(s.n)&&!have.has(s.n)&&!found[s.n]&&!ask[s.n]&&aiOk(s.n,have,line)&&!aiEcho(s.n,line))ask[s.n]={line,clues:s.clues,p:s.p,w:aiWrite(s.n).t};
  }
  for(const n in found)delete ask[n];
  const names=Object.keys(found);
  const out=names.length?{text:base+"\n\nSKILLS\n"+names.map(n=>found[n].w).join("\n"),at:base.length+2,found,ask}:{text:base,at:-1,found,ask};
  AI_CACHE.set(base,out);
  return out;
}
/* A ticked suggestion belongs to the CV it was ticked on. It is kept with that CV's fingerprint; a tick made on
   another CV, in another test copy or before this rule is dropped when a CV is read (CV 4: "Python",
   "Manufacturing experience" and "Health and safety", ticked on other CVs, were counted on CV 4). */
function cvHash(t){let h=2166136261;const s=String(t).replace(/\s+/g," ").trim();for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(36);}
function dropOtherTicks(h){const n=XTRA.length;XTRA=XTRA.filter(x=>x.k!=="conf"||(h&&x.cv===h));if(XTRA.length!==n)saveExtras();}
/* the box on "How we read your CV": what the AI found, and what it asks about */
function aiPanel(){
  if(!CV||!AI.strict)return "";
  const q=s=>"“"+esc(s.slice(0,110))+(s.length>110?"…":"")+"”";
  const found=Object.entries(CV.ai||{});
  const mine=XTRA.filter(x=>x.k==="conf"&&x.cv===CV.h).map(x=>x.n||x.t);
  const ask=Object.entries(CV.aiAsk||{});
  let h=`<h3 style="margin:14px 0 4px">Skills our AI found in your own words</h3>`;
  h+=found.length?`<p class="note">Read on your device by our own AI, trained on 20,000 job-posting sentences. These count like skills you wrote; each one shows the sentence it came from.</p><ul style="margin:6px 0">${found.map(([n,f])=>`<li><b>${esc(n)}</b> <span class="note">· in ${q(f.line)}</span></li>`).join("")}</ul>`
    :`<p class="note">The AI found no skill in your sentences that the dictionary had not already found.</p>`;
  if(ask.length)h+=`<h3 style="margin:12px 0 4px">Does your CV show these? Please confirm</h3><p class="note">The AI is less sure about these. They do not count unless you tick them.</p><ul class="inferlist" style="list-style:none;padding-left:0;margin:6px 0">${ask.map(([n,f])=>`<li><label style="font-weight:400"><input type="checkbox" data-ai="${esc(n)}"${mine.includes(n)?" checked":""}> <b>${esc(n)}</b> <span class="note">· from ${q(f.line)}</span></label></li>`).join("")}</ul>`;
  return h;
}
document.addEventListener("change",e=>{
  const box=e.target&&e.target.closest&&e.target.closest("input[data-ai]");
  if(!box||!CV)return;
  const n=box.getAttribute("data-ai"),f=(CV.aiAsk||{})[n];
  const at=XTRA.findIndex(x=>x.k==="conf"&&(x.n||x.t)===n&&x.cv===CV.h);
  if(box.checked&&at<0){
    if(!f||!f.w){box.checked=false;return;}
    if(XTRA.length>=XMAX){box.checked=false;alert("You already have "+XMAX+" items under Profile extras. Remove one to add another.");return;}
    XTRA.push({k:"conf",t:xClean(f.w,80),n:xClean(n,80),cv:CV.h,w:"",y:""});
  }
  else if(!box.checked&&at>=0)XTRA.splice(at,1);
  else return;
  saveExtras();applyExtras();
});
