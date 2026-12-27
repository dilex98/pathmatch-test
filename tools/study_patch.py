"""study_patch.py - field of study in the education part, and the 60/30/10 weights. Called by add_ai_reader.py.

After it, run `node tools/study_build.cjs <site>` (it writes what each posting asks for into jobs.json, and study_noc.js).
Weights: tools/weights_ahp.py (published studies, not an expert panel). Education shares: in the EU employer experiment
(Humburg et al. 2013) a complete field match scored 64.1, a related one 43.0, an unrelated one 6.2, and field counted 25.8
against 19.3 for the level. So level is 43% of the part and field 57%: match 1, related 0.8, other 0.4 (rounded).
"""
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def apply(site):
    site = Path(site)
    shutil.copy(ROOT / "tools" / "study.js", site / "study.js")
    for name, edits in EDITS.items():
        p = site / name
        t = p.read_text(encoding="utf-8")
        for old, new in edits:
            assert t.count(old) == 1, f"study: {t.count(old)} matches in {name} for: {old[:90]}"
            t = t.replace(old, new)
        p.write_text(t, encoding="utf-8")


EDITS = {
"scoring.js": [
    ("score = Skills (0-70) + Education (0-20) + Credentials (0-10)", "score = Skills (0-60) + Education (0-30) + Credentials (0-10)      (weights: tools/weights_ahp.py)"),
    ("const CAP = { skills: 70, education: 20, credentials: 10 };", "const CAP = { skills: 60, education: 30, credentials: 10 };\n  /* how much of the education part each result of the field-of-study check earns (tools/study_patch.py says why) */\n  const FIELD = { match: 1, any: 1, related: 0.8, unknown: 0.8, other: 0.4 };"),
    ("earns the full 70 (full coverage", "earns the full skills points (full coverage"),
    ("""     Same level or higher in a related field is full marks. The same level in another field still
     shows the person can study at that level, so it keeps most of the points. One level short keeps
     half. Two levels short is a real gap. A degree in progress counts: the person will have it. */""",
     """     The level first: the same or higher keeps everything, one level short half, two short nothing.
     Then the field: the same field, or a posting that names none, keeps it all; a neighbouring field, or one
     we could not read, 80%; another field 40%. A degree in progress counts: the person will have it. */"""),
    ("A posting that states a degree is scored out of 90 and one that does not out of 70.", "A posting that states a degree is scored out of 90 and one that does not out of 60."),
    (" - about 13\n     points -", " - a few\n     points -"),
    ("     same 20 points to everyone", "     same points to everyone"),
    ("function education(asked, have, related) {", "function education(asked, have, field) {"),
    ("""    let share;
    if (gap >= 0) share = related === false ? 0.7 : 1;
    else if (gap === -1) share = related === false ? 0.35 : 0.5;
    else share = 0;
    return { pts: Math.round(CAP.education * share), asked: true, gap, share };""",
     """    const f = FIELD[field] != null ? FIELD[field] : FIELD.unknown;
    const share = gap >= 0 ? f : gap === -1 ? f / 2 : 0;
    return { pts: Math.round(CAP.education * share), asked: true, gap, share };"""),
    ("education(parts.eduAsked, parts.eduHave, parts.eduRelated)", "education(parts.eduAsked, parts.eduHave, parts.eduField)"),
    ("return { CAP, SKILL_FULL,", "return { CAP, FIELD, SKILL_FULL,"),
],
"index.html": [
    ('<script src="scoring.js"></script>\n', '<script src="scoring.js"></script>\n<script src="study.js"></script>\n<script src="study_noc.js"></script>\n'),
    ("  const v=JobMeta.cvEdu(CV.raw||\"\");\n", "  const v=JobMeta.cvEdu(CV.raw||\"\");\n  v.subjects=Study.cvSubjects(JobMeta.cvEduText(CV.raw||\"\"));\n"),
    ("""  const e=(j.od&&j.od.e)||j.ea||(j.desc?JobMeta.eduAsked(j.title+"\\n"+j.desc):0);
  return e>1?e:0;
}""", """  /* High school (2) is left out too: nearly everyone has it, so it handed the full education points to
     every graduate on 10,038 Job Bank postings (cook, labourer) and pushed those jobs up. */
  const e=eduRawOf(j);
  return e>2?e:0;
}
function eduRawOf(j){return (j.od&&j.od.e)||j.ea||(j.desc?studyOf(j).level:0);}
/* the fields of study a posting asks for: null = could not be read, [] = it asks for a level and names no field */
function studyOf(j){
  if(j._study)return j._study;
  let v;
  if(j.od){const c=j.noc&&STUDY_NOC[j.noc.c];v={level:j.od.e||0,subjects:c?c.split(","):null,src:"noc"};
    /* the official text names no field (aircraft mechanic: "an apprenticeship"): use the job's own name */
    if(!v.subjects){const t=Study.subjects(j.title+", "+((j.noc&&j.noc.en)||""));if(t.length){v.subjects=t;v.src="title";}}}
  else if(j.ea&&!j.desc)v={level:j.ea,subjects:j.es||[],src:"text"};
  else if(j.desc){v=Study.readPosting(j.title,j.desc);v.src="text";}
  else v={level:0,subjects:null};
  return j._study=v;
}"""),
    ("eduRelated:JobMeta.eduRelated(fdOf(j).id,ed.fields)};", "field:askEdu?Study.compare(studyOf(j).subjects,ed.subjects):null};\n  parts.eduField=parts.field?parts.field.r:\"unknown\";"),
    ("ea:x.ea||0,mh:x.mh||null,", "ea:x.ea||0,es:x.es||null,mh:x.mh||null,"),
    ("""      +(s.eduGap>=0?" Same level or higher.":s.eduGap===-1?" One level short.":" Two levels or more short.")
      +" A degree in progress counts."
    : "This posting names no degree, so this part is left out and the rest is scaled up to 100.";""",
     """      +(s.eduGap>=0?" Same level or higher.":s.eduGap===-1?" One level short: half.":" Two levels or more short: no points.")
      +(s.eduGap>=-1?" "+fieldTxt(j,s):"")+" A degree in progress counts."
    : eduRawOf(j)===2?"This posting asks for high school only. Nearly everyone has it, so it gives no points: this part is left out and the rest is scaled up to 100. Check it yourself if you did not finish high school."
    : "This posting names no degree, so this part is left out and the rest is scaled up to 100.";"""),
    ("/* how the three parts of the score were counted */\n", """/* the field-of-study line of the breakdown: what is asked, what the CV has, and what that earns */
function fieldTxt(j,s){
  const st=studyOf(j),f=s.parts.field||{r:"unknown"},L=a=>(a||[]).map(i=>Study.label(i)).join(", "),have=L(cvEduInfo().subjects);
  const from=st.src==="noc"?"Usual field for this occupation, from the official NOC text":st.src==="title"?"Field, read from the job title":"Field asked";
  if(f.r==="any")return "It names no field of study, so the level is enough.";
  if(f.r==="unknown")return f.cv?`${from}: <b>${esc(L(st.subjects))}</b>. We could not read the field of your degree, so this counts 80%.`:"We could not read which field it wants, so this counts 80%.";
  return `${from}: <b>${esc(L(st.subjects))}</b>. Your field: <b>${esc(have)}</b>. `+(f.r==="match"?"Same field: 100%.":f.r==="related"?"A neighbouring field: 80%.":"A different field: 40%.");
}
/* how the three parts of the score were counted */
"""),
    ("<tr><th>Skills ${s.skills}/70</th>", "<tr><th>Skills ${s.skills}/${Scoring.CAP.skills}</th>"),
    ("${full}% earns the full 70). A Close", "${full}% earns the full ${Scoring.CAP.skills}). A Close"),
    ("<tr><th>Education ${s.education}/20</th>", "<tr><th>Education ${s.education}/${Scoring.CAP.education}</th>"),
    ("<tr><th>Credentials ${s.credentials}/10</th>", "<tr><th>Credentials ${s.credentials}/${Scoring.CAP.credentials}</th>"),
    ("skills ${s.skills} of 70, education ${s.education} of 20, credentials ${s.credentials} of 10,", "skills ${s.skills} of ${Scoring.CAP.skills}, education ${s.education} of ${Scoring.CAP.education}, credentials ${s.credentials} of ${Scoring.CAP.credentials},"),
    ("<b>${s.skills}</b>/70 Skills", "<b>${s.skills}</b>/${Scoring.CAP.skills} Skills"),
    ("<b>${s.education}</b>/20 Education", "<b>${s.education}</b>/${Scoring.CAP.education} Education"),
    ("<b>${s.credentials}</b>/10 Credentials", "<b>${s.credentials}</b>/${Scoring.CAP.credentials} Credentials"),
    ('row("Skills (of 70)"', 'row("Skills (of "+Scoring.CAP.skills+")"'),
    ('row("Education (of 20)"', 'row("Education (of "+Scoring.CAP.education+")"'),
    ('row("Credentials (of 10)"', 'row("Credentials (of "+Scoring.CAP.credentials+")"'),
    ('"Skills (of 70)","Education (of 20)","Credentials (of 10)","Match"', '"Skills (of "+Scoring.CAP.skills+")","Education (of "+Scoring.CAP.education+")","Credentials (of "+Scoring.CAP.credentials+")","Match"'),
    # the table called a skill that only comes from a degree or a job title "Match" while the score counts it half (I-16)
    ('st:cvf[n]?"M":links[n]?"R":"G",tag:e.first<tl', 'st:cvf[n]?(cvf[n].half?"R":"M"):links[n]?"R":"G",half:!!(cvf[n]&&cvf[n].half),tag:e.first<tl'),
    ("""      }).join("<br>");
      res='<span class="pill w" title="Counts half. Never a match.">Close</span>';""", """      }).join("<br>");
      if(x.half){const c=cv[x.n];onCv=`<i>${esc(xWho(c,x.n))}: not written on your CV as a skill, so it counts half.</i><br>${snip(CV.raw,c.spans[0])}`;}
      res='<span class="pill w" title="Counts half. Never a match.">Close</span>';"""),
    ("<b>Skills (0–70):</b>", "<b>Skills (0–60):</b>"),
    ("weighted, earns the full 70. <b>Words", "weighted, earns the full 60. <b>Words"),
    ("<b>Education (0–20):</b> the degree the posting asks for against the degrees on your CV, on one scale: no degree, high school, college or trade, bachelor, master, doctorate. The same level or higher in a related field earns all 20; the same level in another field keeps most of it; one level short keeps half; two levels short earns none. A degree in progress counts.",
     "<b>Education (0–30):</b> the degree the posting asks for against the degrees on your CV: first the level (college or trade, bachelor, master, doctorate), then the field of study. The same level or higher in the same field earns all 30, a neighbouring field 80% of it, another field 40%. One level short halves it; two levels short earns none. The field comes from the posting's own words, or for Job Bank postings from the official text for the occupation. A posting that asks only for high school gives no education points. A degree in progress counts."),
    ("A posting that names no degree is scored out of 80 and a posting that names neither degree nor certificate out of 70,", "A posting that names no degree is scored out of 70 and a posting that names neither degree nor certificate out of 60,"),
],
}
if __name__ == "__main__":
    import sys
    apply(sys.argv[1])
