/* study.js - what a posting asks people to have STUDIED, and whether the CV's degree is in that field (Dec 28).
 *
 * Before: only the degree LEVEL and one of 18 broad job areas were compared. Now the field itself is read on both sides:
 *   posting with text   the sentences that name a degree ("Degree in Computer Science, Engineering or related field")
 *   Job Bank posting    the official NOC text for its occupation ("A bachelor's degree in accounting is required"), study_noc.js
 *   CV                  its degree lines only
 * Result: "match" (same field) | "related" (neighbour) | "other" | "any" (asks for a level, names no field) | "unknown".
 * Works in the browser and in Node. The subject list is ours, written by hand: change it here.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Study = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const fold = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2018\u2019]/g, "'").toLowerCase();

  /* id, label, group, words (accents and capitals already removed). A subject marked any:1 covers its whole group. */
  const S = [
    ["mech", "Mechanical engineering", "eng", /\b(mechanical|mecanique|mechatroni\w+|mecatronique|hvac|hydraulics?)\b/],
    ["elec", "Electrical and electronics engineering", "eng", /\b(electrical|electrique|electronics?|electronique|electrotechni\w+|electromechani\w+|electromecani\w+|avionics?|avionique|instrumentation|telecommunications?|automation|automatisation|robotics?|robotique|mechatroni\w+)\b/],
    ["civil", "Civil and structural engineering", "eng", /\b(civil|structural engineering|genie (de la construction|du batiment)|geotechni\w+|surveying|geomatics?|geomatique|arpentage)\b/],
    ["indus", "Industrial and manufacturing engineering", "eng", /\b(industrial (engineering|technology|maintenance)|(genie|gestion|maintenance|procedes?) industriel\w*|manufacturing|fabrication|production (engineering|management)|genie de la production|operations research|recherche operationnelle|quality (engineering|assurance|management)|gestion de la qualite)\b/],
    ["chemeng", "Chemical and materials engineering", "eng", /\b(chemical (engineering|technology|process\w*)|chemical,|genie chimique|metallurg\w+|materials (science|engineering)|genie des materiaux|petroleum|petrole|mining|minier\w*|mines)\b/],
    ["aero", "Aerospace engineering", "eng", /\b(aerospace|aerospatial\w*|aeronautic\w*|aeronautique|aircraft|aviation)\b/],
    ["biomed", "Biomedical engineering", "eng", /\b(biomedical (engineering|technology)|genie biomedical)\b/],
    ["enveng", "Environmental engineering", "eng", /\b(environmental engineering|genie de l'environnement|water (treatment|resources))\b/],
    ["eng", "Engineering", "eng", /\b(engineering|engineer|ingenierie|genie|ingenieur|b\.? ?eng|m\.? ?eng|b\.? ?ing|b\.?a\.?sc|m\.?a\.?sc)\b/, 1],
    ["cs", "Computer science and IT", "it", /\b(computer|computing|informatique|informatics|software|logiciels?|information (technology|systems?|security)|technologies? de l'information|systemes? d'information|\bit\b|cyber ?security|cybersecurite|programming|programmation|web (development|design)|networking|management information)\b/],
    ["data", "Mathematics, statistics and data", "it", /\b(mathemati\w+|statisti\w+|actuari\w+|data (science|analytics|engineering)|science des donnees|analytics|quantitative|artificial intelligence|intelligence artificielle|machine learning)\b/],
    ["acct", "Accounting", "biz", /\b(accounting|accountancy|comptab\w+|bookkeeping|cpa|taxation|fiscalite)\b/],
    ["fin", "Finance", "biz", /\b(finance|financial|financier\w*|banking|insurance|assurances?|investment)\b/],
    ["econ", "Economics", "biz", /\b(economics?|economie|economique)\b/],
    ["mkt", "Marketing", "biz", /\b(marketing|merchandising|sales|ventes?|commercialisation|public relations|relations publiques|advertising|publicite)\b/],
    ["hr", "Human resources", "biz", /\b(human resources?|ressources humaines|industrial relations|relations industrielles|labou?r relations|relations de travail)\b/],
    ["sc", "Supply chain, logistics and operations", "biz", /\b(supply chain|chaine d'approvisionnement|logisti\w+|operations management|gestion des operations|procurement|approvisionnement|purchasing|transportation|transports?)\b/],
    ["biz", "Business and management", "biz", /\b(business|commerce|b\.? ?comm?|bba|mba|affaires|general management|(in|en|of|or|ou|and|et) (management|gestion|administration)(?! (de|of|des|du|d')\b)|management (degree|studies|sciences?)|sciences? de la gestion)\b|,\s?(management|gestion|administration)\b(?! (de|of|des|du|d')\b)/, 1],
    ["office", "Office administration", "biz", /\b(office (administration|management)|administrative|bureautique|secretari\w+|secretariat|techniques? de bureau)\b/],
    ["nurs", "Nursing", "health", /\b(nursing|nurses?|infirmi\w+|soins infirmiers)\b/],
    ["med", "Medicine, dentistry and pharmacy", "health", /\b(medicine|medecine|dent(al|istry|aire)\w*|pharmac\w+|veterinar\w+|optometr\w+|dentur\w+|chiropract\w+|midwifery)\b/],
    ["rehab", "Rehabilitation and kinesiology", "health", /\b(kinesiolog\w+|physiotherap\w+|physical therapy|occupational therapy|ergotherap\w+|rehabilitation|readaptation|speech|audiolog\w+|massage|orthop\w+|athletic therapy|exercise (science|physiology)\w*)\b/],
    ["hlth", "Health sciences and care", "health", /\b(health|sante|medical|paramedic\w*|respiratory|radiolog\w+|radiation|sonograph\w+|nutrition|dietetics?|dietetique|gerontolog\w+|epidemiolog\w+|personal support|clinical|ophthalmi\w+|optical sciences|cardiology|electrophysiology|patholog\w+|physician assistant|hearing instrument|homeopath\w+)\b/],
    ["bio", "Biology and life sciences", "sci", /\b(biolog\w+|biochemistry|biochimie|microbiolog\w+|biotech\w*|life sciences?|sciences? de la vie|genetics?|genetique|zoology|botany)\b/],
    ["chem", "Chemistry", "sci", /\b(chemistry|chimie|chemical sciences?|biochemistry|biochimie)\b/],
    ["phys", "Physics", "sci", /\b(physics|physique|engineering physics|astronomy)\b/],
    ["envsci", "Environmental and earth sciences", "sci", /\b(environment(al)?|environnement\w*|geolog\w+|geography|geographie|earth sciences?|ecolog\w+|sustainab\w+|developpement durable|hydrology|meteorolog\w+|atmospheric|geophysic\w+|geoscience\w*|geologique|occupational (health|hygiene)( and safety)?|sante et securite)\b/],
    ["agri", "Agriculture, forestry and food", "sci", /\b(agricult\w+|agronom\w+|agrolog\w+|forest\w*|horticult\w+|animal science|food (science|technology)|sciences? (et technologie )?des aliments|fisher\w+|wildlife)\b/],
    ["psy", "Psychology and counselling", "soc", /\b(psycholog\w+|psycho\w+|counsell?ing|behaviou?r\w*)\b/],
    ["sw", "Social work and community services", "soc", /\b(social (work|services?)|travail social|service social|human services|community (services|development)|child and youth|addictions?|education specialisee|techniques? de travail social)\b/],
    ["socsci", "Social sciences and public policy", "soc", /\b(social sciences?|sciences? (sociales|humaines|politiques?)|sociolog\w+|political science|public (policy|administration)|administration publique|anthropolog\w+|international (relations|development|studies)|criminolog\w+|criminal justice|police|urban (planning|studies)|urbanisme|planning degree|indigenous studies)\b/],
    ["law", "Law", "soc", /\b(law|droit|legal|juridique|ll\.?b|j\.?d|paralegal|notarial)\b/],
    ["edu", "Education and early childhood", "soc", /\b(b\.?ed|early childhood|petite enfance|teach\w+|enseignement|pedagog\w+|(degree|bachelor's?|master's?|diploma|baccalaureat|maitrise|program|programme) (in|of|en|d'|de l')\s?education|bachelor of education|adult education|curriculum)\b/],
    ["comm", "Communications and journalism", "arts", /\b(communications?|journalis\w+|media|broadcasting|publishing|public relations|relations publiques)\b/],
    ["hum", "Languages and humanities", "arts", /\b(english literature|litterature|languages?|langues|linguisti\w+|translation|traduction|history|histoire|philosoph\w+|humanities|liberal arts|religious|theology|library|archiv\w+|museum\w*|creative writing)\b/],
    ["design", "Design and visual arts", "arts", /\b(design|graphic|graphisme|infographie|visual arts?|arts? visuels?|fine (arts?|craft)|(interior )?decoration|art conservation|beaux-arts|animation|illustration|photograph\w+|fashion|multimedia)\b/],
    ["perf", "Performing arts and film", "arts", /\b(music\w*|musique|theatre|dramatic|dance|danse|film|cinema\w*|performing arts)\b/],
    ["arch", "Architecture and building", "build", /\b(architectur\w*|building (science|technology|engineering)|construction|batiment|estimation|drafting|dessin)\b/],
    ["trade", "Trades and mechanics", "build", /\b(weld\w*|soud\w+|pipefitt\w+|steamfitt\w+|sprinkler\w*|plumbers?|electricians?|electriciens?|millwrights?|machinists?|machinistes?|carpenters?|roofers?|mechanic|mecaniciens?|plumbing|plomberie|carpentry|charpenterie|machining|usinage|automotive|automobile|heavy equipment|heavy duty|refrigeration|mechanics|electricite|diesel|cabinet\w*)\b/],
    ["hosp", "Hospitality, tourism and culinary", "serv", /\b(hospitality|hotel\w*|hoteller\w+|tourism|tourisme|culinary|cuisine|cook\w*|baking|boulangerie|restaurant|event (planning|management))\b/],
    ["sport", "Recreation and sport", "serv", /\b(recreation|loisirs?|sports?|physical education|education physique|leisure)\b/],
    ["beauty", "Esthetics and hairdressing", "serv", /\b(esthetic\w*|cosmetolog\w+|hairdress\w+|coiffure|esthetique)\b/]
  ].map((x) => ({ id: x[0], label: x[1], group: x[2], re: x[3], any: !!x[4] }));
  const BY = {}; for (const s of S) BY[s.id] = s;

  /* neighbours across groups or worth naming; inside the engineering, business, IT and health groups all are neighbours */
  const CLOSE_GROUPS = new Set(["eng", "biz", "it", "health"]);
  const NEAR = [["indus", "sc"], ["indus", "biz"], ["eng", "cs"], ["elec", "cs"], ["eng", "data"], ["eng", "phys"], ["mech", "phys"], ["elec", "phys"], ["data", "phys"],
    ["data", "econ"], ["data", "fin"], ["biomed", "bio"], ["biomed", "hlth"], ["chemeng", "chem"], ["enveng", "envsci"], ["civil", "arch"], ["mech", "trade"], ["elec", "trade"], ["aero", "trade"],
    ["bio", "chem"], ["bio", "envsci"], ["bio", "agri"], ["envsci", "agri"], ["bio", "med"], ["bio", "hlth"], ["bio", "nurs"], ["chem", "med"], ["psy", "sw"], ["psy", "hr"], ["psy", "socsci"], ["psy", "edu"],
    ["sw", "socsci"], ["sw", "edu"], ["sw", "hlth"], ["socsci", "law"], ["econ", "socsci"], ["comm", "mkt"], ["comm", "hum"], ["comm", "design"], ["design", "perf"], ["design", "arch"], ["hum", "edu"],
    ["perf", "comm"], ["hosp", "biz"], ["sport", "edu"], ["sport", "rehab"], ["rehab", "sport"], ["arch", "trade"], ["cs", "design"]];
  const near = new Set(); for (const [a, b] of NEAR) { near.add(a + "|" + b); near.add(b + "|" + a); }

  /* the subjects named in a piece of text; the general word (engineering, business) only when nothing finer of its group is named */
  function subjects(text) {
    let t = " " + fold(text) + " ";
    /* the school is not the subject; nor is the employer's trade */
    t = t.replace(/\b((john molson|haskayne|sauder|rotman|desautels|schulich|telfer|ivey|smith|beedie)( school)?( of (business|management))?|(school|faculty|department|college|institute|institut|ecole|faculte) (of|de|des|d')\s?[a-z' &]{3,40}|ecole de technologie superieure|business school|polytechni\w+)\b/g, " ")
      .replace(/\b(software|computer( systems?| science)?|data|network|web) engineering\b/g, "$1").replace(/\bgenie (informatique|logiciel|geologique)\b/g, "$1")
      .replace(/\bgestion de projets?\b|\bequal opportunity[^.]*|\bcase management\b|\btime management\b|\bproject management\b/g, " ");
    const out = [];
    for (const s of S) if (s.re.test(t)) out.push(s);
    const fine = new Set(out.filter((s) => !s.any).map((s) => s.group));
    /* "engineering, business or related": keep the general word when it stands alone in the list */
    return out.filter((s) => !s.any || !fine.has(s.group) || alone(t, s)).map((s) => s.id);
  }
  function alone(t, s) {
    const w = s.id === "eng" ? "(engineering|ingenierie|genie)" : "(business( administration| management)?|commerce|administration|administration des affaires|gestion)";
    return new RegExp("(\\b(in|en|of|or|ou|and|et|as|que|,|/)\\s*|[,/]\\s*)" + w + "\\s*(,|/|\\(|\\bor\\b|\\bou\\b|\\band\\b|\\bet\\b|$|degree|discipline)").test(t);
  }

  /* one sentence that names a degree or diploma, and the level it names (0 to 6, the site's scale) */
  const LV = [
    [6, /\b(ph\.? ?d|doctorate|doctoral|doctorat)\b/],
    [5, /\b(master'?s? (degree|in)|master of (science|engineering|arts|business|applied|commerce|education|public|social|laws|health|nursing|finance|management|architecture)|master's|masters? or (phd|doctora)|bachelor'?s? or masters?|m\.? ?sc\b|m\.? ?eng\b|mba|graduate degree|diplome de maitrise|maitrise (en|es) (?!francais|anglais)|(deuxieme|2 ?e|2 ?eme) cycle|masters or)\b/],
    [4, /\b(bachelor'?s?|baccalaureat|undergraduate degree|b\.? ?sc|b\.? ?eng|b\.?a\.?sc|bba|b\.? ?comm?|university (degree|education|studies)|diplome (universitaire|d'etudes universitaires)|etudes universitaires|premier cycle|1er cycle|(four|4)-?year degree)\b/],
    [3, /\b(college (diploma|degree|certificate|program|education)|college or university|cegep|diplome d'etudes (collegiales|professionnelles)|diplome collegial|(post-?secondary|college-level|two-year|2-year) (diploma|education|program|degree)|technical diploma|post-?secondary|etudes (post-?secondaires|collegiales)|associate'?s? degree|trade school|diploma|diplome|attestation d'etudes)\b/],
    [2, /\b(high school|secondary school|diplome d'etudes secondaires|etudes secondaires|secondaire (v|5)|secondary (v|5)|ged|grade 12|12e annee)\b/]];
  const GENERIC = /\b(degree|diplome|diploma|baccalaureat|bachelor)\b/;
  const NOT_DEGREE = /\b(degrees? of (?!bachelor|commerce|science|arts|engineering|applied)\w+|\d+ ?-?degrees?\b|high degree|degrees? (celsius|fahrenheit|c|f)\b)/g;
  const NOT_ASKED = /\b(tuition|reimburse\w*|scholarship|bourses?|our (employees|team|people)|students (from|in|at|will|who are)|teach(ing)? (high|secondary)|no (degree|diploma|certificate)|aucun(e)? (certificat|diplome|etude)|without a degree|diplomas? (program(me)?s? )?(we|offered)|visitors?|children|graduated from|founded by)\b/;
  const WISH = /\b(asset|preferred|nice to have|an? plus|not required|atout|souhaitable|desirable|would be (an? )?(asset|plus|considered)|ideal(ly)?|idealement|bonus)\b/;
  /* where the degree words stop and something else starts */
  const CUT = /\b(experience|experiences|combination|combinaison|years?|ans|annees|work setting|milieu de travail|tasks|taches|responsibilit\w+|responsabilit\w+|strong|knowledge|connaissances?|ability|capacite|skills|competences|familiar\w*|proficien\w*|valid|valide|licen[cs]e|permis|salary|salaire)\b/;

  function sentences(raw) {
    /* DEC, DEP, AEC and DES are diplomas only in capitals: "Dec 21" is a date and "des" is a French article */
    const t = String(raw || "").replace(/\bDEC\b(?!\.? ?\d)|\bD\.E\.C\.?/g, "diplôme d'études collégiales").replace(/(?<!rogram \()\b(DEP|D\.E\.P\.?|AEC|A\.E\.C\.?)(?![\w])/g, "diplôme d'études professionnelles")
      .replace(/\bDES\b(?= (ou|or|en|est|requis|\(|compl)|[,.;)])/g, "diplôme d'études secondaires")
      .replace(/\bBAC\b|\bBacc?\.? (?=en|in)/g, "baccalauréat ").replace(/\b(B|M|Ph)\.\s?(Sc|Eng|Ing|Com|Comm|A|D|Ed|A\.Sc)\.?(?=[\s,)/])/g, (m) => m.replace(/[.\s]/g, ""));
    return t.split(/[;\n\r•·▪●|]+|(?<=[a-zé)])\.(?=\s|$)|[!?]\s/).map((s) => s.trim()).filter((s) => s.length > 4);
  }
  function part(s) {      /* the part of a sentence around its degree words */
    let f = fold(s).replace(NOT_DEGREE, " ");
    const at = f.search(/\b(degree|diplom\w+|bachelor\w*|baccalaureat|master'?s?|maitrise|bsc|beng|basc|bcomm?|bba|mba|msc|meng|phd|college|cegep|university|universitaires?|universite|post-?secondary|etudes)\b/);
    if (at < 0) return null;
    let from = Math.max(0, at - 50);
    const head = f.slice(from, at), c0 = head.search(new RegExp(CUT.source + "(?!.*" + CUT.source + ")"));
    if (c0 >= 0) from += c0 + 1;
    let seg = f.slice(from, at + 260), rel = at - from;
    const c = seg.slice(rel).search(CUT);
    if (c > 0) seg = seg.slice(0, rel + c);
    return seg;
  }
  /* "Bachelor's required, Master's preferred" asks for the bachelor's; "Bachelor's in X or related field preferred" asks for nothing */
  function onlyWished(f) {
    if (!WISH.test(f)) return false;
    const rest = f.split(/[,()]| but | mais /).filter((c) => !WISH.test(c)), cut = f.split(/[,()]| but | mais /).filter((c) => WISH.test(c));
    const names = (c) => LV.some(([, re]) => re.test(c)) || /\b(degree|designation|mba|master'?s?|maitrise|graduate|diplom\w+)\b/.test(c);
    return !(rest.some(names) && cut.some(names)) && !(/\b(required|requis|exige|obligatoire|minimum)\b/.test(f) && rest.some(names));
  }
  function readPosting(title, raw) {
    const need = [], wish = [];
    for (const s of sentences(raw)) {
      const f = fold(s).replace(NOT_DEGREE, " ");
      if (NOT_ASKED.test(f)) continue;
      let low = 0;
      for (const [lvl, re] of LV) if (re.test(f)) low = lvl;                       /* the lowest bar named, as before */
      if (low === 3 && !/\b(college|cegep|collegiales|collegial|professionnelles|technical|post-?secondary|post-?secondaires|associate|trade|two-year|2-year|attestation)\b/.test(f)
          && LV.some(([l, re]) => l > 3 && re.test(f)) && !/\bdiploma\b/.test(f)) low = 4;  /* "diplôme de baccalauréat" is a bachelor's */
      if (/\b(high school|secondary school|secondaires) (diploma|diplome)?/.test(f) && LV[2][1].test(f) === false) low = 2;
      if (!low && /\bdegree\b/.test(f) && /\bdegree (in|or|and|required|with|from|is|program)\b|\b(related|relevant|appropriate|engineering|science|business) degree\b/.test(f)) low = 4;
      if (!low) continue;
      (onlyWished(f) ? wish : need).push({ low, seg: part(s) || "", s });
    }
    const use = need;
    if (!use.length) return { level: 0, subjects: [], wish: wish.length > 0 };
    const level = Math.min(...use.map((x) => x.low));
    const ids = new Set(); let quote = "";
    if (level > 2) for (const x of use) { const g = subjects(x.seg); if (g.length && !quote) quote = x.s; g.forEach((i) => ids.add(i)); }
    return { level, subjects: [...ids], quote: (quote || use[0].s).replace(/\s+/g, " ").slice(0, 180) };
  }

  /* the subjects of the degrees on a CV: degree lines only, never a list of courses */
  const CVLINE = /\b(bachelor\w*|baccalaureat|bac|licence en|master'?s?|maitrise|b\.? ?sc|b\.? ?eng|b\.?a\.?sc|b\.? ?comm?|bba|mba|m\.? ?sc|m\.? ?eng|ph\.? ?d|doctorat\w*|diploma|diplome|degree|dec|dep|aec|deec|but|dut|bts|major|minor|majeure|mineure)\b/;
  function cvSubjects(eduText) {
    const ids = new Set(), lines = String(eduText || "").split(/\r?\n/);
    for (const l of lines) {
      const f = fold(l);
      if (f.length > 260 || !CVLINE.test(f) || /\b(course ?work|courses?|cours|high school|secondary school|secondaire)\b/.test(f)) continue;
      subjects(l.replace(/\b(18|19|20)\d\d\b.*$/, " ").replace(/\b(minor|mineure)\b.*$/i, " ")).forEach((i) => ids.add(i));
      if (/\b(computer|software) engineering\b|\bgenie (informatique|logiciel)\b/.test(f)) ids.add("eng");      /* a computer engineer is an engineer */
    }
    return [...ids];
  }

  /* asked: subjects the posting names (null = we could not read what it asks); have: subjects of the CV's degrees */
  function compare(asked, have) {
    if (!asked) return { r: "unknown" };
    if (!asked.length) return { r: "any" };
    if (!have || !have.length) return { r: "unknown", cv: 1 };
    let rel = null;
    for (const a of asked) for (const h of have) {
      const A = BY[a], H = BY[h]; if (!A || !H) continue;
      if (a === h || (A.any && A.group === H.group)) return { r: "match", asked: a, have: h };
      if (!rel && ((A.group === H.group && CLOSE_GROUPS.has(A.group)) || near.has(a + "|" + h))) rel = { r: "related", asked: a, have: h };
    }
    return rel || { r: "other", asked: asked[0], have: have[0] };
  }
  return { SUBJECTS: S, label: (id) => (BY[id] || {}).label || id, subjects, readPosting, cvSubjects, compare, fold };
});
