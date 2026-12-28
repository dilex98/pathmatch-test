#!/bin/bash
# save_checks.sh - commits posting-check/checks.jsonl (used by .github/workflows/posting-check.yml)
git config user.name "path-match-bot"; git config user.email "path-match-bot@users.noreply.github.com"
[ -f posting-check/checks.jsonl ] || exit 0
git add posting-check/checks.jsonl; git diff --cached --quiet && exit 0
git commit -qm "Postings checked by Gemini: $(wc -l < posting-check/checks.jsonl)"
for i in 1 2 3 4; do git pull -q --rebase origin main && git push -q && exit 0; sleep 8; done; exit 1
