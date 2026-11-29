# AI skill reader (test copy)

Built on `gaps-after/` (I-24, on the frozen site of Nov 20, 2026; jobs of Nov 18). Compare with that folder: the only
change is the AI reader. Built by `python3 tools/add_ai_reader.py ai-after`.

## What it does, simply

The dictionary finds a skill only when the CV uses the skill's own words. The AI reads each work line and recognises the
skill when it is said in other words:

| CV line | Dictionary | AI |
|---|---|---|
| "Analyzed, troubleshot, and debugged scanner issues…" | nothing | **Troubleshooting** |
| "Automated operational workflows and tasks…" | nothing | **Workflow automation** |
| "Worked cross-functionally with maintenance and quality…" | nothing | **Cross-functional work** |

- **Sure finds (strict reader)** count like written skills. Every posting that uses one marks it
  "AI-found in: <the CV line>", so the person sees the proof.
- **Less sure finds (bold reader)** are only asked about: "Does your CV show these? Please confirm". They count once ticked,
  marked "you confirmed", and are saved with the person's Profile extras (on their device only).
- It reads the summary, work, projects, skills and volunteering lines only. Never the name and contact lines, education,
  certificates, languages, hobbies, awards or references.
- It never repeats a skill the dictionary already found, and only names skills the matcher reads back exactly.
- **It runs in the browser.** Nothing is sent anywhere; the privacy policy does not change.

## The AI

Our own model, not a chatbot: one small yes/no scorer per skill (logistic regression on word and word-piece clues,
`tools/train_reader.py`), run in JavaScript by `tools/reader.js`, which reads lines exactly like the Python trainer
(`tests/reader.test.js`: largest score gap 1e-15).

Taught by Gemini, at $0: 20,000 public job-posting sentences, each labelled by up to 3 Gemini runs; a skill counts when 2 of 3
agree (`tools/label_sentences.py`, `labels*/`). No CV text was ever sent to Gemini.

Retrained Nov 29 without the two vague skills that the check by hand marked wrong most ("Monitoring", "Evaluation").

| | Strict (counts) | Bold (please confirm) |
|---|---|---|
| Skills it knows | 292 | 452 |
| Right, by Gemini's labels (posting sentences / CV lines) | 84% / 82% | 73% / 72% |
| **Right, checked by hand** (`answer_key/RESULTS.md`, 262 finds) | **98%** | **94%** |
| File | 2.4 MB | 3.4 MB |

Why "by hand" is higher: Gemini's labels miss real skills, so a correct find it did not list is scored as a mistake.

## What to know

- It adds skills only where the dictionary misses them. A CV that already uses the dictionary's words gets few or no AI
  finds; that is right, not a fault.
- It is shy: it finds about 1 in 7 of the skills a line holds that it knows. What it says, it is nearly always right about.
- The two readers add about 6 MB to the first visit (less once compressed), loaded after the dictionary, so the page is
  usable before they arrive; the CV is read again when they do. Reading a CV takes milliseconds.
- Education, certificates and courses turning into skills is the next part; it is not in here.

## Tests

`node tests/ai.test.js` (real browser, desktop and phone; made-up CV): 35 checks, all pass. Includes: finds with their
lines, nothing read from contact/education/languages/hobbies, finds count, tick → counts → "you confirmed" → untick → gone,
no CV text leaves the page, no sideways scrolling on a phone.
The earlier suites still pass on this folder: creds 35, gaps 40, read 31, score 34, stage 31, unknown 11, words 87.
