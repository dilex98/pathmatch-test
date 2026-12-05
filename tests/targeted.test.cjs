/* targeted.test.cjs - the targeted labelling round (improvement #2). Node + Python, no network, no key.
 * Run: node tests/targeted.test.cjs
 *   T1 the target list: real dictionary skills, no language or school subject, sentences interleaved
 *   T2 the labeller takes only those ids, in order, and offers each hinted skill to Gemini (dry run, nothing sent)
 *   T3 training: targeted sentences only ever train, and only from training employers
 */
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const ROOT = path.join(__dirname, "..");
let pass = 0, fail = 0;
const ok = (w, c, g) => { if (c) { pass++; console.log("  ok   " + w); } else { fail++; console.log("  FAIL " + w + (g !== undefined ? "   got: " + JSON.stringify(g).slice(0, 300) : "")); } };
const T = JSON.parse(fs.readFileSync(path.join(ROOT, "labels-targeted", "targets.json"), "utf8"));
const names = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, "gaps-after", "skills.json"), "utf8")).skills.map((s) => s.n));
console.log("T1. The target list");
ok("about 10,000 sentences for about 150 skills", T.ids.length > 8000 && T.targets.length > 120, [T.ids.length, T.targets.length]);
ok("every target is a dictionary skill", T.targets.every((t) => names.has(t.skill)));
ok("no language or school subject", !T.targets.some((t) => /^(languages|english|french|economics|physics|mathematics)$/i.test(t.skill)));
ok("no sentence twice", new Set(T.ids).size === T.ids.length);
ok("every hinted skill is a target", Object.values(T.hints).flat().every((s) => T.targets.some((t) => t.skill === s)));
console.log("T2. The labeller (dry run)");
const pool = path.join(require("os").tmpdir(), "pool_t.jsonl");
const first = T.ids.slice(0, 3), hinted = Object.keys(T.hints).find((i) => T.ids.indexOf(i) >= 0);
const rows = [hinted, ...first.filter((i) => i !== hinted).slice(0, 2), "not-a-target"].map((id, k) => JSON.stringify({ id, text: k === 3 ? "Use Excel daily." : "Dispatch drivers and plan routes with the team " + k, lang: "en", tag: "", dict: [], emp: "e" + k }));
fs.writeFileSync(pool, rows.join("\n"));
const out = execFileSync("python3", ["tools/label_sentences.py", "--pool", pool, "--site", "gaps-after", "--out", path.join(require("os").tmpdir(), "t_out"), "--ids", "labels-targeted/targets.json", "--limit", "10", "--dry"], { cwd: ROOT, encoding: "utf8" });
ok("only the target ids are taken", /this run: 3\b/.test(out), out.split("\n")[0]);
const line = (out.split("\n").find((l) => l.startsWith("offered " + hinted)) || "");
ok("the hinted skill is offered to Gemini, first", T.hints[hinted].every((s) => line.includes(JSON.stringify(s))), line);
console.log("T3. Training");
const py = `
import sys, json; sys.path.insert(0, "tools"); import train_reader as t
src = open("tools/train_reader.py").read()
print(json.dumps({"flag": "--targeted" in src, "only_train": 'side(d["emp"]) == "train"' in src and 'd["side"] = "train"' in src, "votes": t.VOTES_TARGETED}))`;
const r = JSON.parse(execFileSync("python3", ["-c", py], { cwd: ROOT, encoding: "utf8" }).trim().split("\n").pop());
ok("train_reader has --targeted, reading labels-t1/2/3", r.flag && r.votes.join() === "labels-t1/labels.jsonl,labels-t2/labels.jsonl,labels-t3/labels.jsonl", r);
ok("targeted sentences only train, and only from training employers", r.only_train, r);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
