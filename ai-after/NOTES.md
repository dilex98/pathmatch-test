# AI skill reader (test copy)

Built on `gaps-after/` (I-24, on the frozen site of Nov 20, 2026; jobs of Nov 18). Compare with that folder: the only
changes are the AI reader and the fixes below. Built by `python3 tools/add_ai_reader.py ai-after`, then
`node tools/ai_postings.cjs ai-after`.

## What it does, simply

The dictionary finds a skill only when the text uses the skill's own words. Our own small AI reads each sentence and
recognises the skill when it is said in other words ("troubleshot scanner issues" -> Troubleshooting). It runs in the
browser: nothing is sent anywhere, so the privacy policy does not change.

- **On the CV.** Sure finds (strict reader) count like written skills and show the sentence they came from
  ("AI-found in: ..."). Less sure finds (bold reader) are only asked about: "Does your CV show these? Please confirm".
  A tick counts, marked "you confirmed", and belongs to that CV only.
- **On the postings.** The same strict reader reads each posting's requirements and tasks, so both sides use the same
  skill names. A posting skill the AI read says "read by our AI" in the table, with its sentence.

## Version 2 (Nov 29): what the sample CVs showed, and what was fixed

Dilex ran Sample CV 4 on version 1 and sent 34 screenshots; the four sample CVs were then run in a real browser, as
PDFs, on every version (the CVs stay off this repo). Each problem below has automatic checks that fail on version 1.

| # | Problem (where it was seen) | Fix | Checks |
|---|---|---|---|
| P1 | Ticks from other CVs and test copies counted on CV 4 ("Manufacturing experience", "Health and safety", "Python") | a tick keeps its CV's fingerprint; others are dropped when a CV is read | `ai_regress` P1 |
| P2 | Lines that are not sentences were read: a "**Present**" in a date line -> Executive presentations; a heading in capitals holding "ÉCHANGE" -> Change management; the second half of a sentence the PDF broke made CV 3 jump from 38 to 47 | broken sentences are joined; date, title, employer and capital-heading lines are skipped | `ai_regress` P2 |
| P3 | The AI echoed the dictionary ("Problem-solving methodologies" next to "problem solving") | a find holding a skill of 2+ words read in the same sentence is dropped | P3, `posting_ai` P12 |
| P4 | Good finds thrown away ("Phone handling", "Process optimization"): their own names are not search words | written with a search word that reads back as that skill; any extra skill only if the CV or the sentence shows it | P4 |
| P5 | An e-mail address read as a skill (recruiting@... -> Recruitment) | addresses and links blanked before any search | P5 |
| P6 | Half sentences as Gaps ("safely operate powered", "Coordinate domestic", "documented according") | phrases ending on a non-ending word, starting with an adverb, or a verb plus one word are dropped (2.4% of stored phrases, nearly all filler) | P6 |
| P7 | The table counted company-part skills ("Integrity", "Diversity and inclusion") the score leaves out | the table counts what the score counts | P7 |
| B | The AI's CV finds could never match a posting: postings were read by the dictionary only | the AI reads postings too (requirements, tasks, preferred) | `posting_ai` P8-P13 |
| B | First version on postings: about 55% right on 40 samples (benefits, slogans, "contact the recruiter") | benefits / applying / "not needed" / "will be provided" sentences skipped; Networking, Customer success, Persuasion never read from a posting; about 82% right on 40 new samples | `posting_ai` P10, P11 |
| C | The AI learned words, not meaning; few wordings per skill | a meaning model (multilingual-e5-small, too big for a phone) labelled 19,378 more posting sentences on GitHub's machines; the strict reader learned from them | `labels-silver/report.json` |
| D | Date and heading lines fooled the reader itself | 6,000 no-skill lines (dates, employers, places, headings, student exchanges) taught as "no skill"; 20,000 more sentences being labelled for free | `negatives` |
| - | "Networking" means computer networks in the dictionary, but Gemini used it for professional networking | never named by the AI | `posting_ai` P11 |

## The readers

| | Strict v1 | Strict v2 (counts) | Bold v1 | Bold v2 (please confirm) |
|---|---|---|---|---|
| Taught by | 20,000 sentences, 2 of 3 Gemini votes | + 19,378 meaning-model sentences (half weight) + 6,000 no-skill lines | 20,000 sentences | + 6,000 no-skill lines |
| Held-out employers, CV-style lines | 82% right, 13.9% of skills found | **84% right, 15.4% found** | 72% right, 32.3% found | 72% right, 31.9% found |
| Held-out employers, posting sentences | 84% right, 10.9% found | 84% right, **12.1% found** | 73%, 25.6% | 73%, 25.1% |
| Skills the dictionary misses, found | 87 | **98** | 263 | 258 |
| The 200 lines Dilex checked by hand | 101 right, 1 wrong (sure finds) | **108 right, 2 wrong** | 148 right, 6 wrong (confirm) | 140 right, 5 wrong |
| Date / heading lines (`negatives`, 10 each) | 3 wrong finds | **none** | 4 wrong finds | **none** |

The meaning model itself, tested the same way: 87% right, 12% found on posting sentences; 85% right, 13% on CV lines.
Better than our reader by a little, not by a lot, and ~118 MB, so it teaches but never ships. On the bold reader the
meaning model's sentences cost recall (121 of the 148 hand-checked "please confirm" finds kept, against 148), so the bold
reader is taught with the no-skill lines only.

## The four sample CVs, in a browser, uploaded as PDFs (fresh browser memory; the CVs are not in this repo)

| CV | Top-20 average: no AI (gaps-after) | version 1 | version 2 | What the AI does in version 2 |
|---|---|---|---|---|
| CV1 | 50.2 | 50.2 | 50.4 | asks about 2 plausible skills (version 1: 10, mostly wrong, from headings and broken lines) |
| CV2 | 46.3 | 46.3 | 46.6 | 3 sure finds, all right (Records management, Technical writing, Infrastructure); 2 questions |
| CV3 | 37.8 | **47.0** (false) | 37.8 | nothing (version 1 counted a machinery skill from half a sentence) |
| CV4 | 47.1 | 49.3 | 49.4 | Logistics coordination, Project reporting; asks Project communication, Meets deadlines, Records management, Phone handling |

In Dilex's own browser, version 1 also counted the leftover ticks (P1), so CV 4 scored higher there than in this table.
CV 4's first posting (PPG, Shipping / Logistics Coordinator): 63 without the AI, 64 now; "safely operate powered" and
"transportation environment" are no longer Gaps; the AI reads "Distribution" and "Records management" in it, which CV 4
shows only as a "please confirm" item.

Hand checks of the AI on postings, 40 random finds each: 22 right (first version), 33, 34 and 33 right after the rules.

## Version 3 (Nov 29): the applicant's own answers

Dilex, on CV 4's first posting: some Gaps are things CV 4's person has done but did not write ("transportation costs",
"order queues", "shipment status"). The AI is too shy to catch all of them, so the applicant can now answer.

- **On each posting's keyword table**, a Gap asks "Do you have this?" with **Some of it -> Close** and **Yes -> Match**; a
  Close offers **I have this fully -> Match**. A Match offers nothing (an answer only ever raises a keyword).
- **A hint** under the Gap, when there is one: *"Our AI: your CV may show this (Order management): 'Analyze and generate
  purchase orders.'"* when the posting's sentence and a CV sentence share a skill the bold reader sees in both (for a
  dictionary skill, that very skill; never a skill the posting already counts as a Match); or *"Your CV mentions: ..."*
  when a CV sentence uses the phrase's main (last) word ("transportation costs" -> "Calculated ... costs"). No hint is
  better than a wrong one: a common last word ("information") gives none. On CV 4's first posting: 10 hints, all to a
  sensible sentence (checked by hand).
- **Nothing changes until the applicant recalculates.** After the first answer a bar asks: **Recalculate my top 10 now**,
  or **Review the rest of my top 10 first**; then it waits ("3 keywords changed") with one button.
- An answer counts in **every posting with the same keyword**, and is shown as **"You said you have this. Not written on
  your CV."** wherever it appears. Score, card and table read the same rows, so their counts always agree (I-16).
- Answers belong to **this CV** (fingerprint; the last 5 CVs are remembered, on this device only). Another CV starts with
  none; **Remove** takes one back; "Remove my CV" removes them.

Tests: `claims` (browser, desktop and phone, made-up CV): 45 checks. Every earlier suite still passes (428 checks in all).

**Dec 4: the AI box shows the jobs side too.** Each skill in "Skills our AI found in your own words" and "Please confirm"
now says how many of the person's top 10 jobs ask for it ("asked for by 3 of your top 10 jobs"), or, when none asks for
it by name, the broader skill they do ask for ("your top 10 jobs ask for the broader Logistics (7 of 10), already counted
from your CV"), or "not asked for by your top 10 jobs". The box is drawn again once the jobs are scored, and after a tick.
On CV 4 this shows why the AI moved its score little: its top 10 ask for Logistics, Reporting and Communication, which
its own words already earn. Tests: `claims` C0 (51 checks).

**Dec 4: "ll bring" (GitLab "Ecosystem Operations Specialist").** The phrase cutter split "you'll" at the apostrophe; "you"
is a filler word but the leftover "ll" was glued to the next word ("ll bring", "re excited", "ll love", "ve built"...).
And the heading "What you'll bring" was unknown (only "What you bring"), so it was read as a sentence and the requirements
under it kept the tag "Task"; "What You Will Bring" was even read as Task. Fixed in `tools/heading_fix.py`: a contraction's
end is never part of a phrase (and old stored ones are filtered); what you'll bring / need / have, who you are, what we're
looking for -> Required; "what you will" -> Task only for do / be doing / work on. The card no longer shows the job title
(weight 0) as a red Gap: its chips and colour bar show the keywords the score counts. Re-read 16,693 postings. Sample CVs,
top-20 average: CV1 50.4 -> 50.4, CV2 46.6 -> 45.7, CV3 37.8 -> 37.8, CV4 49.4 -> 49.0 (no inflation, no page error).
Tests: `headings` (18; 8 fail on the earlier version), `ai_regress` P8.

**Dec 4: retrained on 40,000 labelled sentences** (the free labelling finished Dec 1; 40,000 agreed, 50,026 skills). All
readers scored on the same held-out employers of the new test set (`tools/eval_reader.py`, 4,614 sentences):

| | Right | Found (sentences / CV lines) | Skills |
|---|---|---|---|
| Strict, kept (20k + meaning model) | 83.4% | 12.1% / 15.1% | 291 |
| Strict, 40k + meaning model (not used) | 83.6% | 10.3% / 13.3%; at equal accuracy about the same as kept | 449 |
| Bold, before | 73.1% | 24.2% / 30.8% | 451 |
| **Bold, 40k (now)** | **72.0%** | **27.7% / 35.3%** | **687** |

More data did not make the strict reader better (at equal accuracy it finds about the same, and it lost 32 of the
hand-judged right finds), so it stays. The bold reader finds about 15% more for about 1 point of accuracy; 40 of its new
"please confirm" finds judged by hand: 35 to 37 right. It is also taught lone date words ("Present" alone was read as
Executive presentations): none of the 20 date/heading lines finds a skill. On CV 4 it now asks about Shipping and
receiving ("Receive and handle shipments") and Materials management ("Monitor parts and material availability"). Scores
do not move until a tick. The meaning model on 40k: 86% right, 14.5% found (12,940 silver sentences).

**Dec 4: a specific skill and its broad family are Close (half), both ways** (`tools/family_links.py`). A posting asking
for "Advanced Excel" from a CV with "Excel", or for "Logistics" from a CV with "Logistics coordination", was a Gap; it is
now Close, shown as post "Advanced Excel" ~ CV "Excel" (same family), with the reason. Half credit, never a Match. Family:
the broad name, word for word and in order, inside the specific one. Left out after listing all 592 such pairs of the
dictionary: vague broad names (Management, Planning, Operations...), other meanings (Languages / Compilers and languages),
word order (Design systems / Energy systems design), laws and credentials (Banking and finance law). In
`report()`, so score, card and table agree. Sample CVs, top-20 average: CV1 50.4 -> 50.4, CV2 45.7 -> 45.7, CV3 37.8 ->
38.5 ("Quality Control Testing" ~ "Quality control"), CV4 49.0 -> 50.4 ("Database management" ~ "Databases",
"Procurement for projects" ~ "Procurement"). Tests: `family` (13; 4 fail on the earlier version).

## What to know

- The AI is still shy: it finds about 1 skill in 7 that a sentence holds. What it says, it is nearly always right about.
  On the four sample CVs it adds 0 to 3 sure skills each; a CV written in the dictionary's own words gets few, which is
  right.
- On postings it is about 83% right (by hand, 3 samples of 40). The mistakes left are word senses ("Gas Analyzers" ->
  Data analysis, "surveillance during dialysis" -> Patrol and surveillance): more teaching sentences fix those, and 20,000
  more are being labelled for free (about 1 to 2 weeks), then the readers are retrained.
- The two readers add about 6 MB to the first visit (less compressed), loaded after the page is usable.
- Education, certificates and courses turning into skills is the next part; it is not in here.

## Tests (all pass on this folder; the new ones fail on version 1)

`ai_regress` (browser, P1-P7 and the posting table), `posting_ai` (stored keywords = page; posting rules), `negatives`,
`ai` (browser, desktop and phone, made-up CV), `reader` (Python = JavaScript), and the earlier suites: creds, gaps, read,
score, stage, unknown, words.

## Education, certificates and courses into skills (Dec 4, improvement #3)
- **New map entries, as drafts** (tools/credential_drafts.json, put in by tools/credential_drafts.py):
  - Degrees: human resource management, business technology management / information systems, marketing, international business, finance.
  - Certificates: Microsoft PL-300 (Power BI Data Analyst) and Google Data Analytics.
  - Each skill names the course or exam objective it comes from: the Concordia 2026-27 calendar for the majors (required courses only, not electives), Microsoft Learn's PL-300 study guide, and the Coursera program page.
  - Degree skills count half (Close); a certificate's examined skills count as a Match.
- **Drafts are unsigned.** Each carries `checked: false` and `draft: true`. The page uses them in this test copy only, and every skill they give says "draft, not yet reviewed".
  - To make one count for real, a person reads it against its source, signs it (`checked`, `checked_on`, `checked_against`) and removes `draft`.
  - Before anything moves to the live site, unsigned drafts must be signed or taken out.
  - To review: should the existing "Accounting or commerce degree" entry keep "finance" in its field words, now that Finance has its own entry?
- **Course titles**: the dictionary already reads them in the education part ("Database Management" gives Database management). The AI does not read course titles: tried on 32 titles, it guessed too often ("Marketing Research" read as Research and development).
- **School projects**: a line such as "Academic project: …", "Capstone project: …" or "Projet de fin d'études : …" in the education part is read by the bold AI. What it finds is only asked about ("from a school project you listed"); it never counts without a tick.
- **Tests**: tests/edu.test.js (19 checks). On the old version 7 of the first 8 fail and it then stops (no project reader). creds.test.js gains 5 draft checks. All other suites pass.
- **Four sample CVs**, measured privately: CV 4 gains 1 skill; the others are unchanged. Their degrees were already in the map, and none lists a school project under education.

## Inference from job titles, and words read in the wrong sense (Dec 4, improvements #3 and #2)
**Words read in the wrong sense (posting side, and CVs too).** Example: 19 dental employers "asked for" Heavy civil construction and Heritage building conservation. "Rubber dams" read as dams, and "restorations" read as heritage restoration.
- How the bad words were found: the dictionary was run again on the 40,000 Gemini-labelled posting sentences (tools/sense_check.cjs). For each word that triggers a skill, we counted how often Gemini (2 of 3 votes) agreed, counting only sentences where Gemini was offered that skill.
  - Overall, Gemini agreed with 51% of triggers.
  - 313 (skill, word) pairs fired at least 6 times with 10% or less agreement. Dropping them removes 10.5% of triggers and keeps 99.4% of the ones Gemini agreed with.
- A second check with our own AI reader covered all 198,000 posting sentences (tools/sense_reader.cjs). Alone, it also flags correct words it rarely saw ("espagnol" → Spanish), so a reader flag counts only when Gemini also disagreed (at least 3 sentences, 15% or less). That gives 432 guarded pairs in all. 139 reader-only flags wait in tools/sense_review.json for a person.
- The matcher skips a guarded pair (tools/sense_guard.py): the word no longer gives that skill. Other spellings still count ("heavy civil", "tunnels"), and the word can still give other skills. Accents and a plural "s" don't matter.
- All 16,693 postings with text were read again: 7,436 changed, and counted posting skills fell 5.4%. Biggest drops:
  - Software development: "informatique" in degree lists.
  - Integrity, Curiosity, Proactivity: "intégrité des données", "curious approach".
  - Public administration: "government" in employer descriptions.
  - Statistical analysis: "does".
- Postings carrying only a title (Job Bank) keep their old lists.

**Skills that go with a job title (tools/implied.js).** For each dated job title on the CV, the page finds postings whose title has the same words (seniority, shift and place dropped; "Coordinator, Production" = production coordinator). It suggests skills that at least half of those employers ask for, and at least 3 times more often than postings overall. Rules:
- At least 5 employers. Each employer counts once, and the same template ad under several employer names counts once.
- It never falls back to one vague word ("coordinator"). Languages, soft skills and general skills are never suggested.
- At most 4 suggestions, "please confirm" only, and each says "asked for by N% of the K employers posting ... jobs".
- Measured on employers held out from training: 21% of postings get a suggestion, and about 31% of suggested skills appear in that one posting's own list. A posting lists only about 8 skills, so this understates how often the person has the skill. Before template ads were counted once, the same measure read 46%, inflated by Job Bank postings sharing their occupation's list.
- Real examples: Warehouse Associate → Frequent lifting 73%, Forklift operation 55%. Software Engineer → Programming, Python. Dental Assistant → nothing (template noise removed).

**Tests**: tests/implied.test.js (22, Node) and tests/implied_page.test.js (12, browser). On the old version 7 of 12 fail, and the page test stops (no aiImplied). All other suites pass.

**Four sample CVs**, private:
- Top-20 averages: CV1 50.4 → 50.6, CV2 45.7 → 45.8, CV3 same, CV4 50.4 → 49.9.
- Top 10 by job title: CV1 and CV3 keep 9, CV2 keeps all 10 in a new order, CV4 keeps 8 (in: Freight & Logistics Planner, Inventory clerk).
- Title suggestions appear for CV 4 only (from "Production Coordinator").

## The AI finds too little: a targeted labelling round (Dec 4, improvement #2, in progress)
- Demand vs examples: 1,708 skills are asked for by postings. Picked: 147 skills asked by 40+ postings that have fewer than 60 agreed Gemini labels (e.g. Dispatching: 186 postings, 14 labels). Left out:
  - soft and general skills;
  - languages and school subjects;
  - 100 skills Gemini rarely confirms even when offered (under 3% of 40+ offers), e.g. Food safety and hospitality, Evaluating, Retail operations. These are over-triggered in postings and should be reviewed as wrong senses.
- 10,071 unlabelled public posting sentences picked (tools/build_targets.cjs): half where the dictionary finds the skill, half where only our reader suspects it (that skill is added to Gemini's choices). At most 3 per employer per skill, interleaved.
- Labelled daily in three independent votes (label.yml, labels-t1/2/3). Started Dec 5 00:49 UTC; about 3–5 days.
- Then retrain with `train_reader.py --targeted`. These sentences train only, and only from training employers; validation and test stay the random 40,000, so before/after scores compare fairly.

### Result of the targeted round (Dec 5): not used; both old readers kept
- Labelling finished in one day ($0). Vote 1: 10,071 sentences; vote 2: 10,068; vote 3: the 4,773 where they disagreed. 8,223 sentences got 2 agreeing votes.
- Both readers were retrained with `--targeted`, using the same settings as before. Reports are in reader-targeted-trial/; the models are not committed.
- **Strict** (counts on its own): 562 skills, up from 291.
  - At the same precision on the held-out test, it finds only slightly more: CV lines 18.6% vs 17.1% found, at about 81%.
  - On the hand-judged key it needs a lower cut-off to keep its right finds. There it has 93 right and 2 wrong ("parking meter mechanisms" read as Metrology), just under the 98% bar.
  - Kept the old one: the strict reader counts without asking.
- **Bold** (asks "please confirm"): 811 skills, up from 687.
  - Held-out: CV lines found 36.2% vs 35.3%, precision 71.1% vs 71.4%, a near tie.
  - On the hand key, its extra finds net about +6 right and +3 wrong: plumbing "fixtures" read as Jig and fixture design, FP&A as Personal financial planning, "marketplace trends" as Marketplace platforms.
  - The 124 new skills alone are 54% right on held-out sentences.
  - Not worth 1 MB more on the phone, so the old one is kept.
- **Lesson:** more examples no longer make this kind of model (word clues per skill) much better. On rare skills it learns the word, not its sense.
- **Better use of the new labels:** Gemini's confirmed sentences show phrasings the dictionary misses. Those can become new dictionary words, each checked against all the labelled sentences before it is added.

## Inference by meaning: two tests (Dec 5). Neither beats our word readers yet; site unchanged
Same held-out employers, lines and yardsticks for all. Reports: meaning-engine/report.json and meaning-finetune/report.json.
- **The yardstick is fuzzy.** Two Gemini runs agree on only ~65% of the skills they name (~56% beyond the dictionary). The "close" score, which also accepts a broad/specific family member, adds only 1–2 points for any engine.
- **Plain e5 + nearest labelled meanings** (tools/meaning_engine.py):
  - CV lines: 9.4% found at 84% right, or 21.7% at 67%.
  - Phone-sized prototypes: 9.3% at 74%.
  - It groups sentences by topic, not by skill.
- **e5 fine-tuned on our labels** (sentence ↔ skill name, 90,000 pairs, 1 pass, 2 hours on GitHub; tools/meaning_finetune.py):
  - Nearest labelled meanings: 11.3% found at 83%, or 24.5% at 70.5%.
  - Matching by skill name alone fails: 1.6–4.8% found.
- **Our word readers on the same lines:** strict 15.1% at 83%, bold 35.3% at 71%.
- **Hand key:**
  - Fine-tuned at 83% keeps 43 of 101 right finds and has 0 wrong (strict: 89 kept, 1 wrong).
  - At 70% it keeps 64 right, with 1 wrong and 21 new finds.
- **Where meaning is better:**
  - It never fired on the held-out no-skill lines (dates, headings, employers). Strict fired on 2, bold on 11.
  - Beyond the dictionary at 83%, it finds 202 right of 282 (strict: 194 of 254).
- **Cost:** the model is ~118 MB (maybe ~30 MB compressed), plus its memory of labelled meanings. Heavy for phones.
- The fine-tuned model is kept as a GitHub workflow artifact for 30 days.

## Word readers + meaning model TOGETHER: a clear win (Dec 5)
tools/meaning_ensemble.py; report in meaning-ensemble/report.json. Rules were picked on the validation employers and scored once on the test employers, the same as before.
- **Counting on its own (about 82% right):**
  - Together (all labelled meanings): 24.8% of skills found on CV lines at 81.4% right. The strict reader alone finds 15.1% at 83.4%.
  - Hand key: 148 right finds kept, against 108 for strict alone, with the SAME 2 wrong. 0 junk lines fired on (strict alone: 2).
  - The rule: strict ≥ 0.7, unless the meaning model gives < 0.05 (second opinion); or bold ≥ 0.9 AND meaning ≥ 0.5 (agreement); or meaning ≥ 0.95.
  - Phone-sized meaning (5,354 typical meanings): 20.6% at 82.3%; hand key 140 right / 2 wrong; 1 junk line.
- **Please confirm (about 70% right):**
  - Together: 44.4% found at 68.2% (bold alone: 35.3% at 71.1%). Phone-sized: 41.8% at 69.4%.
  - Hand key: 226 right kept (bold: 224), same wrong, and 56 new finds to judge.
- **Cost to bring it to the site:**
  - The fine-tuned e5 model is ~118 MB in 8-bit as is. Keeping only the word pieces our English/French text uses should bring it to ~35 MB.
  - Typical meanings take ~2 MB. It would run with transformers.js in the browser, loaded on demand.

## The meaning model is in the test copy (Dec 5, "build it")
- **What runs:** the e5 model fine-tuned on our labels, made small by tools/meaning_export.py.
  - Word pieces 250,002 → 41,554 (all our English/French text, plus every single character); the same cut into pieces on 4,000/4,000 lines.
  - ONNX, 8 bits: 38 MB.
  - Its readings are close to the full model's (cosine 0.967 on average), so the typical meanings (5,354) and the rules were re-picked WITH the small model (tools/meaning_ensemble.py --onnx).
- **Held-out test with the small model:**
  - Counting: CV lines 20.8% found at 82.7% right (strict alone: 15.1% at 83.4%).
  - Please confirm: 42.2% at 68.1% (bold alone: 35.3% at 71.1%).
- **Hand key (counting):** 135 right finds kept (strict alone: 108), the same 2 wrong, and 3 new finds, all right: Salesforce configuration → CRM tools, AI agent engineering → AI agents, administrative policies → Administrative procedures.
- **Rules (meaning/meanings.json):**
  - Count: strict ≥ 0.6 and meaning ≥ 0.1; or bold ≥ 0.9 and meaning ≥ 0.5; or meaning ≥ 0.85.
  - Confirm: the looser rule picked the same way.
- **The page** (tools/meaning_block.js, tools/meaning_patch.py):
  - The model loads only when a CV is read, from this site only (transformers.js web build and the onnxruntime-web wasm build are vendored in tools/vendor/meaning-lib).
  - The word reader shows results at once; when the meaning model has read the CV's sentences, the page reads the CV again with both.
  - If the model cannot run, the word reader works alone as before.
  - The AI box says which: "Read twice: by words and by meaning" / loading / works alone.
- **Browser vs Python** on the 200 hand-checked lines: identical decisions on 190 lines (count) and 192 (confirm); 140 finds each, 135 shared. The differences are borderline skills (8-bit arithmetic differs a little between engines).
- **Speed** (this machine; the processor slowed 4×/6× to stand in for a phone):
  - Model start: 5 s / 19 s / 27 s.
  - Reading 30 CV sentences: 1.8 s / 4.8 s / 8.6 s.
  - First visit downloads about 52 MB; the browser keeps it.
- **Four sample CVs**, private:
  - CV 4: 5 more counted skills from its own sentences, all checked against their sentence (Shipping and receiving, Materials management, Records management, Phone handling, Project communication); one weaker find dropped (Project reporting).
  - CV 1: +1 (Blueprint and code reading). CV 2: −1 (Technical writing). CV 3 unchanged.
  - Top 10 kept: 9, 10, 10, 9.
- **Tests:** tests/meaning_page.test.js (14). On a page without the model it fails at once. All 19 suites pass.
- **Still to do:** postings are still read by the word readers only (the meaning model would have to read 200,000 posting sentences, in Node or on GitHub); a better 8-bit conversion (per-channel) could bring the small model closer to the full one.

## Dec 5 (evening): gentler compression (#2) and postings read by meaning too (#1)
- **#2, the 8-bit storage** (tools/meaning_export.py now tries four ways and keeps the one closest to the full model).
  - Similarity to the full model, on average / weakest 1% of lines:

    | Storage | Average | Weakest 1% |
    |---|---|---|
    | Per-tensor u8 (before) | 0.967 | 0.874 |
    | Per-channel u8 (chosen, 38.4 MB) | 0.980 | 0.885 |
    | Per-channel s8 | 0.980 | 0.896 |

  - Held-out results stay about the same: counting, CV lines 20.8% found at 82.5% right; please confirm, 42.6% at 68.5%.
  - Hand key (counting): 136 right / the same 2 wrong; 6 new finds, all right (MATLAB, Tendering, Credit analysis...).
  - Browser vs Python: identical decisions on 187/200 lines (count) and 194/200 (confirm).
  - New counting rule: strict ≥ 0.525 and meaning ≥ 0.2; or bold ≥ 0.9 and meaning ≥ 0.5; or meaning ≥ 0.85.
- **#1, postings** (tools/posting_sentences.cjs, tools/meaning_postings.py, on GitHub in 69 min).
  - The 316,999 different sentences the postings reader hands to the AI were read by the same small model and combined with the word readers by the counting rule.
  - On held-out posting sentences: 16.8% found at 82.1% right (strict alone: 12.1% at 83.2%).
  - 46,112 sentences differ from the word reader alone (37,961 skills added, 10,633 word finds vetoed). They are listed by fingerprint in meaning/posting_reads.json (1.7 MB). tools/ai_postings.cjs and the page's posting reader (postRead) use the same list, so a posting's score and its table agree; any other sentence is read by the strict word reader as before.
  - Vetoes of a word the sentence literally contains change nothing: the dictionary finds those on its own. The vetoes that matter remove AI guesses, e.g. a degree line read as Accounting, or "Sales-driven mindset" read as Sales.
  - All 16,693 postings with text re-read: 6,381 changed in the part the score counts; counted posting skills +3.8%.
  - A random 30 of the added skills, judged by hand: 24 right (80%; the posting AI was ~83%). The wrong ones are things like onboarding clients read as Onboarding, a drug test as Quality control testing, and two from company descriptions, which the score does not count.
- **Four sample CVs:** top-20 averages 51.4 / 45.9 / 38.6 / 49.6; top 10 kept 9, 10, 10, 8.
- **Tests:** tests/meaning_postings.test.js (7: same fingerprint in page and Node; the list decides its sentences; stored = what the page reads, on 40 postings). posting_ai P8 now uses the same list. All 21 suites pass.

## Answering keeps your place (Dec 27)
- Dilex: "when I click that I have some of it, it takes me to the top of the list; I want to continue where I left off".
- **Cause:** each answer (Gap → Close/Match, Close → Match, Undo, Remove) rebuilds the posting's keyword table, and its scroll box (.mapscroll) started again at the top.
- **Fix (tools/claims_block.js, refreshKeepPlace):** before the rebuild, remember how far each scroll box in the card was scrolled and where the answered row sat on the screen; put both back after.
- **Check:** claims C8, at computer and phone size. The old page fails it (table back to scroll 0); the new one keeps the row within 4 px. All 59 claims checks pass.

## Phone: postings did not appear (Dec 27)
- **What Dilex saw:** on an iPhone, in the Claude app's browser, with a CV already saved, "Loading postings…", then "Could not reach the server, so no postings are shown".
- **What we know:**
  - That message covered ANY error while the list was downloaded, read or prepared, not only the network.
  - With a CV saved, the meaning model (~40 MB and its engine) started loading at the same moment as the 25 MB job list (2.2 s vs 3.0 s in the test). On a phone, that is a likely memory peak.
  - The page needs ~245 MB of script memory once the postings are in (the same page without the AI: ~188 MB).
  - Not the cause: Safari's missing features (none used), and lookbehind in patterns (the live site already uses it, and the phone read the CV).
  - Not tested here: real Safari/WebKit (it cannot be downloaded in the work environment).
- **Fix:**
  - The meaning model waits until the postings are in (meaning_block.js, jobsReady), so the two never load at once.
  - The list is downloaded with one retry.
  - The message now says which step failed and why: could not download (reason) / could not be read on this device, maybe memory (reason) / downloaded but could not be prepared (error).
- **Check:** tests/phone_load.test.js (6, iPhone screen). The old page fails 5.
- **Later the same day:** the top 10 said "None of the 0 postings fits all of your choices" when nothing had loaded. It now says the postings are loading, or did not load with the reason and a Reload button.
- **jobsReady fix:** the earlier version counted the small Job Bank list (which can arrive first), so the meaning model could still start early. It now waits for the main list to be read AND prepared (LIST_READY). phone_load: 8 checks.
- **Confirmed on Dilex's iPhone (Dec 27, 11:58):** after these fixes the postings load (80,291) and the top 10 appears. The likely cause was the two big downloads at once (memory).
- **Dec 27, evening:** on the iPhone the meaning model then stayed on "loading" with no error. The status line now shows the step, the MB received and the seconds; after 180 s it gives up and names the step (MEAN_GIVE_UP_S).
- **Dec 27, night:** the iPhone then said why: "Step: the model. TypeError: Load failed" (iOS 18.7, Safari). That is Safari's word for a download that broke off: the 38 MB model did not arrive in one go.
  - **Fix:** the page fetches the model and the engine itself, in 4 MB pieces (Range requests), each piece tried up to 5 times, and keeps them in the phone's Cache API afterwards. The model is then started with onnxruntime-web directly (the same engine as before, so the readings are the same; transformers.js is still used for cutting words into pieces).
  - **Check:** tests/meaning_download.test.js (6). A piece-serving server breaks three pieces and one whole download. The old page fails like the iPhone ("network error" at "the model"); the new one is ready, reads like Python, and loads from the phone's store on the second visit.
- **Confirmed on Dilex's iPhone (Dec 27, 23:26):** "✓ Read twice: by words and by meaning"; the combined finds show (Shipping and receiving, Project communication). Phone test done.

## Full check of the final version before the PR (Dec 27, night)
- **Every test suite**, on the exact version that would go live: 25 suites, 0 failures.
  - JavaScript (24): ai 35, ai_regress 31, claims 59, creds 40, edu 20, family 13, gaps 40, headings 18, implied 22, implied_page 12, meaning_download 6, meaning_page 14, meaning_postings 7, negatives 20, phone_load 8, posting_ai 22, read 31, reader 8, score 34, stage 31, targeted 9, unknown 11, words 87, infer 18 (on its own folder, infer-after).
  - Python labelling tests: 22.
- **The four sample CVs**, measured privately (the tool was rebuilt after the work environment was reset). Top-20 averages 51.4 / 45.9 / 38.6 / 49.6: exactly the Dec 5 numbers, so today's phone and download changes changed no result.
  - Every CV was read by both engines (meaning model "ready"), with no page errors.
  - Note: two different files are named "Sample CV 1"; the Dec 5 numbers come from 8c1bfe73 (the other gives 54.1).
- **Real iPhone (Safari, iOS 18.7):** postings load, the top 10 shows, "Read twice: by words and by meaning".
- **Seen in this check, for later:** CV 1's top 10 is mostly Job Bank occupation profiles with "Employer not named", with near-duplicates (automation technician twice; aircraft maintenance technician and aircraft mechanic). Some title suggestions are off for the person (CV 4, a production coordinator: "Construction and estimating").

## Score weights: a literature-derived AHP (Dec 28, corrected) - applied in ai-after, see the next section
- **Why:** Prof. Ali asked for 70/20/10 to be justified by people who hire. No panel yet, so tools/weights_ahp.py builds the comparisons from published employer studies. No figure is an expert's answer given to us, and it must not be presented as an expert survey.
- **Result:** Skills / Education / Credentials = 61 / 31 / 8 -> proposed 60 / 30 / 10. With every source: 53 / 37 / 11 (nearest 55 / 35 / 10). Report both.
- **What the second check corrected:** the first result (51/37/12, rounded 50/35/15) counted studies of YEARS of relevant experience (SHRM and EU experiments, one AHP) as skills, against the tool's own rule; our score gives no points for years. Two sources were added (WEF 2025, a Turkish AHP with 4 raters). The correction was made after seeing the first result.
- **Checks on 61/31/8:** CR 0.010; equal weights 59/32/9; leave one out: skills 57-62, education 28-34, credentials 7-10; bootstrap 95%: S 53-64, E 24-41, C 5-18; skills never reached 70 in 10,000 resamples.
- **Weak points:** leaving out the years studies also removes the only two human choice experiments; what is left is mostly surveys and small AHPs. SHRM's 37/35 were read from an unclear chart. Sackett 2022 gives no new figure for education (0.10 is the 1998 one).
- **Effect on the four CVs, 60/30/10** (private copy): top 10 kept 7, 9, 8, 8; averages 51.4/45.9/38.6/49.6 -> 58.1/50.2/47.0/52.7. The rise is education points, not better matches.
- **Reach:** 16,155 of 80,291 postings (20%) ask for a degree. Elsewhere the education part is left out.
- **Before applying it:** the education part checks degree level and a broad field only; the field of study should be compared more precisely.

## Education: the field of study, and 60/30/10 applied (Dec 28, test copy only)
- **An old problem had come back.** The degree and the mandatory licences a career-page posting asks for (ea, mh) were lost when jobs.json was refreshed: education was scored for 0 of 21,736 career-page postings. The live site has the same gap (0 of 13,526 on Dec 27). Back now: 6,038 ask for college or more, 885 name a mandatory licence. tests/study.test.js part D fails if it is lost again. **After every refresh of jobs.json run `node tools/study_build.cjs <site>`; the live collector needs this step in the PR.**
- **The old level reader** took the French word "des" for a high-school diploma, "Dec 21" for a DEC, "master data" and "MD" for a master's. tools/study.js reads only sentences that name a degree, and leaves out wishes ("preferred"). Reading 60 random postings by hand: 3 or 4 wrong, corrected since. Not an independent check.
- **Field of study.** 42 subjects (EN/FR), written by us. Posting side: its own words (4,854 postings), or the official NOC text for Job Bank occupations (183 of 203), or the job title. CV side: degree lines only. Same field, or none named, 100%; neighbour or unreadable 80%; other 40%; one level short halves it. Shares from the EU employer experiment (field 25.8 vs level 19.3; match 64.1, related 43.0, unrelated 6.2). Which fields are neighbours is our judgement.
- **High school only** (10,038 Job Bank postings) gives no education points: it handed every graduate full marks for jobs like cook or labourer.
- **Table and score agree** on a skill that only comes from a degree or a job title: Close, not Match (I-16 again).
- **Four CVs, old copy -> now:** top 10 kept 5, 8, 1, 6; named employers 2/9/1/7 -> 5/10/8/9; averages 51.4/45.9/38.6/49.6 -> 51.5/48.4/45.7/61.9. Weights alone (70/20/10 -> 60/30/10, same reader): 9, 9, 7, 10 kept. So the reader changed the lists, not the weights.
- **Weak point:** for a CV with few skills (CV 3), education gives most of the points.
- **Not proven better yet:** a blind rating by people decides that.

## Test: Gemini and whole postings (Dec 28) - a test only, nothing on the page changed
- **What was sent:** 200 public career-page postings (200 employers, 50 French, 18 fields; no Adzuna/Jooble), contact lines removed. No CV. Files in posting-test/. $0.
- **Judged blind by Claude, not by a person:** 219 finds in round 1, 145 fresh ones in round 2. A skill is right when the person hired uses it or must have it.
- **Round 1, Gemini alone** (whole posting, 4 per request) against the PathMatch AI inference agent (dictionary + AI): agent 15.5 skills a posting, 64% right, 84% of all right skills found; Gemini 3.5 Flash Lite 4.4 a posting, 87% right, 32% found; 3.1 Flash Lite 4.1, 86%, 30%.
- **Round 2, Gemini 3.1 Flash Lite as checker** (one posting per request: judges each find of the agent, adds what is missing): 65% right -> 82% (95% range of the gain: +15 to +20 points), and 12% more right skills. Of the finds it removed 41 of 45 were wrong; of its additions 42 of 50 were right.
- **Our 64% is lower than the 82% quoted before:** that figure is the AI part against Gemini's labels; this one is everything the agent reads in a posting, mostly the dictionary, judged by hand on whole postings.
- **Typical agent mistakes:** "Extended health care" (a benefit) read as Healthcare and clinical; "par le code" as Python; "subject to change" as Change management; employer descriptions; personal traits.
- **Education and years:** agent and Gemini agree on education in 167 of 199 and on years in 166 of 199 postings. Read the differences before choosing.
- **Cost:** 1.74 million tokens in for 200 postings, 16 minutes. The free daily limit for all postings is not measured yet.

## Years of experience read again (Dec 28, in the test copy)
- The old reader turned line breaks into spaces before reading, and missed "4–7 years", "one to three years", "dix (10) années", "12 months", "7+ years in B2B marketing". Agreement with Gemini on 200 postings: 167 -> 196 (the reader was tuned on these 200, so expect a little less elsewhere).
- 1,768 more postings give a number of years. The level (who sees the posting) changed for 771 of 16,693, mostly mid-level -> senior (376).
- A weak title ("Associate", "Assistant", "Clerk") now gives way to the years asked, the rule Job Bank postings already followed.
- tools/years_block.js, years_patch.py; **after every refresh of jobs.json run `node tools/years_build.cjs <site>`** (like study_build.cjs). tests/years.test.js: 23 checks, 9 fail on the old copy.

## Gemini checks all career-page postings (started Dec 28, in progress)
- .github/workflows/posting-check.yml: 12,591 different postings (779 repeats read once), twice a day until done; answers in posting-check/checks.jsonl. Same prompt, model (3.1 Flash Lite) and one posting per request as the test. The other model (3.5) answered only 130 of 200 and dropped more right skills.
- Not used by the page yet. Next: apply the removals and additions to the stored skills AND to the table on the card, then compare the four top 10s.
- **Built, waiting for the answers:** tools/checks_patch.py (page and matcher), tools/posting_check_apply.cjs (puts the checks on jobs.json as `ck` and reads the stored skills again; can be re-run). Tried on the 200 test postings: 495 skills out, 203 in, and the score's list and the card's table agree on every one of them. An added skill needs its words in the posting's text (not the title), and a language needs a language word: Gemini once "proved" French by quoting a French job title. tests/checks.test.js.
- **First run (Dec 28 evening):** 217 postings, then the free allowance ran out (about 500 requests a day for the model, tests included). At that pace the 12,591 take about 25 days.
- Tried in a private copy on the 226 postings covered (the top ones of the four sample CVs): top 10 kept 10, 8, 8, 8; averages 51.5/48.4/45.6/62.2 -> 51.6/51.0/45.5/60.9. Not applied to ai-after yet.
- Hand check of 50 random changes (Claude, not blind): removals about 22 of 25 right, additions only about 15 of 25 (84% in the test). New rules in posting_check_apply.cjs: nothing is added from a degree line, nothing named in the job title is removed.
- Next run first repeats the 200 test postings with 4 per request (posting-test/check-b4.jsonl). If it judges as well as one per request, the pace becomes about 4 times faster.
- **4 postings per request (Dec 29, the 200 test postings again):** same verdict as one per request on 90.6% of the finds. On the 109 labels that do not depend on either: wrong skills removed 13 of 31 against 14, right skills lost 3 of 78 against 4. On the second sample (drawn from the one-per-request answers, so it favours them): 75% right against 82%. It removes 2.6 a posting against 3.6. Decision: the priority postings one per request, the others four.
- The scheduled run of Dec 29 08:37 UTC never started (GitHub); five start times a day now.

## Gemini's removals applied to the first 1,455 postings (Dec 30, test copy)
- All 951 priority postings are checked. Applied: **removals only** (3,078 skills out). Hand check of 75 fresh changes (Claude, not blind): removals 25 of 30 right, additions 32 of 45, so additions stay in checks.jsonl but are not used (`--add` puts them back; the top 10s are the same either way).
- Never removed: what the job title names (65 cases), Microsoft Office and Excel (Gemini removed them where the posting asks for them).
- Most removed: Sales, Accountability, Proactivity, Recruitment, Works under pressure, Accounting, IT support, Healthcare and clinical (74 to 141 times each): company descriptions, hiring text, degree lists and traits.
- Four CVs, before -> after: top 10 kept 10, 8, 8, 8; averages 51.5/48.4/45.6/62.2 -> 52.0/50.3/45.6/61.4. The lists hardly move; the gain is fewer false gaps. CV 4 gains a "Health and Safety Advisor", which does not fit.
- Re-run `node tools/posting_check_apply.cjs ai-after` as more checks arrive. **After a refresh of jobs.json, in this order:** ai_postings.cjs, study_build.cjs, years_build.cjs, posting_check_apply.cjs.
- Gemini jobs now retry when Google does not answer in time (two runs had stopped on it).

## Gemini's removals: 6,410 postings (Jan 2, test copy)
- 6,032 of 12,591 texts checked, about 500 requests and 2,000 postings a day. 8,148 more skills out; counted skills per checked posting 15.0 -> 13.9.
- Hand check of 40 removals from the 4-per-request postings (Claude, not blind): of the 36 whose words could be shown, about 32 right. Wrong ones: "BI tools" (Dashboards), "Notions de bases de données" (Database management), "invoicing".
- Four CVs: same top 10s and averages as on Dec 30.
- tests/phone_load.test.js: its first check failed now and then because its stopwatch ran late while the page was busy. It now uses the browser's own download times and a job list slowed to 12 s; it fails on a copy where the model does not wait, and passed 5 of 5 on the real one.
