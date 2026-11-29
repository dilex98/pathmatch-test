# The human check: 200 lines, 262 findings (checked by Dilex, Nov 28-29, 2026)

The lines are CV-style rewrites of posting sentences from employers the readers never saw in training.
For each finding the question was: "does this line really show this skill?"

| Reader | Used as | Right | Share | 95% range |
|---|---|---|---|---|
| Strict (reader-strict) | counts automatically | 101 of 103 | **98.1%** | 93.2% - 99.5% |
| Bold, extra finds only (reader-bold) | "please confirm" tick boxes | 150 of 159 | **94.3%** | 89.6% - 97.0% |
| Both | | 251 of 262 | 95.8% | 92.6% - 97.6% |

Against the Gemini labels the strict reader measured 82%: the labels undercount it, because a real skill the
teacher forgot was scored as a mistake. The person's check is the measure that counts.

**Beyond the dictionary:** on these lines, 137 of the readers' findings were skills the dictionary did not find
there; 128 of those (93%) were right.

## The 11 wrong findings

| | Line (start) | Found | Why it is wrong |
|---|---|---|---|
| 2a, 8a, 11a | "monitor performance", "monitored cluster health", "monitored files" | Monitoring | too vague to be a useful skill |
| 9a | "Evaluated B2B software and SaaS businesses" | Evaluation | too vague |
| 9b | same | B2B sales | evaluating businesses is not selling |
| 4a | "Built... production dashboards and data models" | Dashboards | marked wrong by the checker |
| 144a | "Managed external agencies, vendors, and freelancers" | IT vendor management | not IT |
| 150a | "...claims requiring verification" | Claims management | another sense of "claims" |
| 165b | "Demonstrated reliability" | Reliability analysis | personal reliability, not engineering |
| 178a | "financial retail operations in a bank branch" | Retail operations | banking, not stores |
| 187b | "escalation point for network issues" | Networking | IT networks vs. professional networking |

Fixes: "Monitoring" and "Evaluation" are taken out of what the readers may name (too vague); the word-sense
mistakes (claims, reliability, networking, retail) are the kind the "please confirm" step exists for.

## What the readers missed

The checker also listed skills the readers did not name. Kept as misses: those the line clearly shows
(about 44, e.g. vendor relations, Kanban, mentorship, data entry, pricing, MATLAB, Tcl/Perl). Not counted:
general skills the site never suggests on purpose (communication, problem solving, attention to detail,
autonomy, decision making), languages (read by the language check), and skills the line does not show
(e.g. Git or CI/CD for "managed the full SDLC"). All are kept in verdicts.json.

The 200 lines were chosen among lines where a reader found something, so they measure how often a finding
is right, not how much is found. How much is found was measured on the whole test set: with the dictionary,
the share of real skills found rises from 45% to 51%.

## Decision: GO

Strict reader: 98% right, so its findings can count automatically. Bold reader: 94% right, shown only as
"please confirm". Both pass the bar set before the test (8 in 10).
