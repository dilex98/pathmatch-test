"""meaning_patch.py - puts the meaning model into a TEST copy (Dec 5). Called by add_ai_reader.py.

Copies, into <site>/meaning/:
  model/      the small fine-tuned model (meaning-site/: tokenizer, config, onnx/model_quantized.onnx)
  meanings.*  the typical meanings of each skill and the "together" rules (meaning-site/, tools/meaning_ensemble.py)
  lib/        transformers.js (web build: the tokenizer and model loader) and onnxruntime-web (wasm build), kept in
              tools/vendor/meaning-lib so the page loads nothing from other servers
and changes the page: an import map for the two libraries, tools/meaning_block.js before aiBlock, aiBlock using both
engines once the meaning model has read the CV's lines, and a status line in the AI box.
If meaning-site/ is missing (not built yet), it does nothing and the page stays word-only.
"""
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def apply(site):
    site = Path(site)
    src = ROOT / "meaning-site"
    if not (src / "onnx" / "model_quantized.onnx").exists():
        print("meaning_patch: meaning-site/ not built; the page stays word-only")
        return False
    m = site / "meaning"
    (m / "model" / "onnx").mkdir(parents=True, exist_ok=True)
    for f in ("config.json", "tokenizer.json", "tokenizer_config.json"):
        shutil.copy(src / f, m / "model" / f)
    shutil.copy(src / "onnx" / "model_quantized.onnx", m / "model" / "onnx" / "model_quantized.onnx")
    for f in ("meanings.json", "meanings.bin"):
        shutil.copy(src / f, m / f)
    if (src / "posting_reads.json").exists():
        shutil.copy(src / "posting_reads.json", m / "posting_reads.json")
    shutil.copytree(ROOT / "tools" / "vendor" / "meaning-lib", m / "lib", dirs_exist_ok=True)

    p = site / "index.html"
    t = p.read_text(encoding="utf-8")
    block = (ROOT / "tools" / "meaning_block.js").read_text(encoding="utf-8")
    pairs = [
        ("<head>", '<head>\n<script type="importmap">{"imports":{"onnxruntime-web":"./meaning/lib/ort.wasm.min.mjs",'
                   '"onnxruntime-common":"./meaning/lib/ort.wasm.min.mjs"}}</script>'),
        ("function aiBlock(base){", block + "\nfunction aiBlock(base){"),
        ("  for(const line of aiLines(base)){\n    for(const s of AI.strict.read(line))",
         "  const LINES=aiLines(base);\n"
         "  /* both engines once the meaning model has read every line (meaning_block.js); word readers alone until then */\n"
         "  const both=meanReadyFor(LINES);\n"
         "  if(!both&&LINES.length)setTimeout(()=>meanScan(base),0);\n"
         "  for(const line of LINES){\n"
         "    if(both){\n"
         "      for(const s of aiCombine(line)){\n"
         "        if(AI_NEVER.has(s.n)||have.has(s.n)||found[s.n]||!aiOk(s.n,have,line)||aiEcho(s.n,line))continue;\n"
         "        const f={line,clues:s.clues,p:s.p,w:aiWrite(s.n).t,meaning:s.meaning};\n"
         "        if(s.level===\"count\"){found[s.n]=f;delete ask[s.n];}else if(!ask[s.n])ask[s.n]=f;\n"
         "      }\n"
         "      continue;\n"
         "    }\n"
         "    for(const s of AI.strict.read(line))"),
        ('DICT.setReader(s=>AI.strict.read(s).map(x=>x.n));JOBS.forEach(j=>{delete j._map;});',
         'DICT.setReader(postRead);JOBS.forEach(j=>{delete j._map;});loadPostReads();'),
        # Dec 27: a phone showed "Could not reach the server" for an error that may not be the network. The list is
        # downloaded with one retry, and the message now says which step failed and why.
        ('    const r=await fetch("jobs.json",{cache:"no-cache"});   // asks the server if it changed (a 304 costs nothing)\n'
         '    if(!r.ok)throw new Error("HTTP "+r.status);\n'
         '    const d=await r.json();',
         '    LOAD_STEP="download";\n'
         '    let d;\n'
         '    for(let tries=0;;tries++){\n'
         '      try{const r=await fetch("jobs.json",{cache:"no-cache"});   // asks the server if it changed (a 304 costs nothing)\n'
         '        if(!r.ok)throw new Error("HTTP "+r.status);\n'
         '        LOAD_STEP="read";d=await r.json();break;}\n'
         '      catch(e){if(tries>=1)throw e;LOAD_STEP="download";await new Promise(z=>setTimeout(z,3000));}\n'
         '    }\n'
         '    LOAD_STEP="prepare";'),
        ('  }catch(e){\n    note.textContent="Could not reach the server, so no postings are shown. Reload the page to try again.";',
         '  }catch(e){\n'
         '    const why=((e&&(e.name||""))+(e&&e.message?": "+e.message:"")).slice(0,160)||"unknown error";\n'
         '    console.error("postings:",LOAD_STEP,e);\n'
         '    note.textContent=LOAD_STEP==="download"\n'
         '      ?"Could not download the postings ("+why+"). Check the connection and reload the page."\n'
         '      :LOAD_STEP==="read"\n'
         '      ?"The postings could not be read on this device ("+why+"). It may be short of memory: close other tabs and reload. If it happens again, please send us a screenshot of this message."\n'
         '      :"The postings were downloaded but could not be prepared on this device ("+why+"). Please send us a screenshot of this message.";'),
        # Dec 27: with no postings loaded, the top 10 said "None of the 0 postings fits all of your choices", which
        # hides the real reason. It now shows the loading state or the error, with a reload button.
        ('  if(!t.out.length){\n    $("tlead").textContent=`None of the ${nf(JOBS.length)} postings fits all of your choices.`;',
         '  if(!JOBS.some(j=>!j.mine)){\n'
         '    const why=($("liveNote")||{}).textContent||"";\n'
         '    const failed=/could not|could not be/i.test(why);\n'
         '    $("tlead").textContent=failed?"The postings did not load, so there is no top 10 yet.":"Loading the postings\u2026";\n'
         '    v.innerHTML=`<div class="empty">${esc(failed?why:"The list of postings is still loading. On a phone this can take up to a minute.")}${failed?`<br><button class="btn" style="margin-top:10px" onclick="location.reload()">Reload the page</button>`:""}</div>`;\n'
         '    $("tactions").hidden=true;$("tgaps").hidden=true;$("tmarket").hidden=true;\n'
         '    return;\n'
         '  }\n'
         '  if(!t.out.length){\n    $("tlead").textContent=`None of the ${nf(JOBS.length)} postings fits all of your choices.`;'),
        ('    $("herostat").textContent="The postings could not be loaded.";\n  }',
         '    $("herostat").textContent="The postings could not be loaded.";\n    if(typeof renderMatches==="function")try{renderMatches();}catch(_){}\n  }'),
        ("let SERVER_AT=null;\nasync function loadServer(){", "let SERVER_AT=null,LOAD_STEP=\"\",LIST_READY=false;\nasync function loadServer(){"),
        ("    heroStat();fillDetails();paintProfile();\n    run();\n  }catch(e){",
         "    heroStat();fillDetails();paintProfile();\n    run();\n    LIST_READY=true;   /* meaning_block.js waits for this before loading the meaning model */\n  }catch(e){"),
        ("  let h=`<h3 style=\"margin:14px 0 4px\">Skills our AI found in your own words</h3>`;",
         "  let h=`<h3 style=\"margin:14px 0 4px\">Skills our AI found in your own words</h3>`+meanStatus();"),
        ("Read on your device by our own AI, trained on 20,000 job-posting sentences.",
         "Read on your device by our own AI, trained on job-posting sentences labelled by Gemini."),
    ]
    for old, new in pairs:
        n = t.count(old)
        assert n == 1, f"meaning_patch: {n} matches for {old[:70]!r}"
        t = t.replace(old, new)
    p.write_text(t, encoding="utf-8")
    return True
