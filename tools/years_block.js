  /* the number of years of experience a posting asks for; null when it names none (rewritten Dec 28: "4–7 years", "one to two years",
     "dix (10) années", "12 months" and "7+ years in B2B marketing" were missed). Several numbers: the largest one asked for,
     but inside one sentence with "or" between two degree routes ("Master's and 3 years or Bachelor's and 5") the smallest. */
  const YW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10, douze: 12, quinze: 15 };
  const YN = "(?:\\d{1,2}(?:[.,]5)?|" + Object.keys(YW).join("|") + ")";
  const YRE = new RegExp("(?<![\\w$.,-])(" + YN + ")(?:\\s*\\(\\s*\\d{1,2}\\s*\\+?\\s*\\))?\\s*(\\+|plus\\b|or more\\b|ou plus\\b)?\\s*(?:(?:-|to|a|et|and|or|ou)\\s*(" + YN + ")(?:\\s*\\(\\s*\\d{1,2}\\s*\\))?\\s*\\+?\\s*)?(?:full |complete |consecutive |annees? )?-?(years?|yrs?|ans|annees?|months?|mois)\\b['’]?", "g");
  /* years that are not experience: the company's age, a person's age, a contract, a degree's length, a plan, a benefit */
  const YNOT_BEFORE = /\b(?:we(?:'ve| have)?|our|nous|notre|nos|company|entreprise|for (?:over|more than|almost|nearly|the past|the last)|over the (?:past|last|next)|(?:past|last|next|prochaine?s?|derniere?s?|every|chaque|tous les|within|after|apres|d'ici|in the|since|depuis|founded|history|celebrat\w+|fort de|top)|contrat de|contract of|term of|mandat de|duree de|aged?|age|at least (?:18|19|21)|minimum age)\b[^.;]{0,22}$/;
  const YNOT_AFTER = /^\s*(?:old\b|of age\b|d'age\b|et plus d'age|contract|term\b|fixed|mandate?|warranty|guarantee|(?:or (?:a )?(?:graduate|master\w*) )?degree|diploma|program\w*|college|university|undergraduate|bachelor|apprenticeship|in business(?=\s*$|\s*[,;.!]| since)|in a row|ago\b|vest\w*|cliff|roadmap|plan\b|horizon|renewable|renouvelable|probation|maternity|leave\b|vacation|of (?:growth|service|innovation|history|excellence|success|continuous growth|probation|vacation|high school|study|studies|post-?secondary|university|college)|d'existence|d'histoire|d'etudes?|de scolarite|post-?secondary|to complete|pour)/;
  function yearsAsked(text) {
    /* cut into lines and sentences first: fold() turns line breaks into spaces */
    const lines = String(text || "").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/(\d)\s*\+?\s*-\s*(\d)/g, "$1-$2").replace(/(\d+ years?) to less than \d+ years?/gi, "$1").split(/[\r\n•]+|(?<=[a-zé)])[.;](?=\s|$)/).map((l) => fold(l).replace(/^[^a-z0-9(]+/, ""));
    let best = null;
    for (const s of lines) {
      const here = []; let m; YRE.lastIndex = 0;
      while ((m = YRE.exec(s))) {
        const num = (x) => (YW[x] != null ? YW[x] : parseFloat(String(x).replace(",", ".")));
        let n = num(m[1]); const mon = /^(month|mois)/.test(m[4]);
        const before = s.slice(Math.max(0, m.index - 60), m.index), after = s.slice(m.index + m[0].length, m.index + m[0].length + 200);
        const asks = /\b(?:require\w*|minimum|min\.?|at least|must|you(?:'ve)?|vous|au moins|exige\w*|requis\w*|candidate?s?|possede\w*|detenir)\b/.test(before);
        /* "With over 20 years of experience providing the best logistics solutions, Charger..." is the employer talking of itself */
        if (/(?:^|[.!] |, )(?:with|backed by|avec|fort\w* de)\s+(?:over|more than|nearly|almost|plus de|pres de)?\s*$|\b(?:built on|drawing on|ranging from|bringing)\b[^.]{0,20}$/.test(before) && !/\b(?:you|candidate|vous)\b/.test(before)) continue;
        if (/\b(?:isn't|is not|n'est pas)\b[^.]{0,20}$/.test(before)) continue;
        if ((YNOT_AFTER.test(after) && !/^\s*of [^.]{0,60}\bexperience\b/.test(after)) || (YNOT_BEFORE.test(before) && !asks)) continue;
        const exp = /\bexp(?:erience\w*|\b)/;
        const near = exp.test(after) || exp.test(before) || /\bexperience\w*\b/.test(s.slice(0, m.index));
        /* no word "experience" on the line: only a plain list item ("7+ years in B2B marketing") */
        const item = m.index < 45 && (m[2] || m[3] || asks) && /^\s*(?:of|in|as|with|work\w*|manag\w*|lead\w*|sell\w*|build\w*|design\w*|develop\w*|[a-z]+ing|en|dans|comme|a titre|de)\b/.test(after);
        const alone = m.index < 4 && !after.trim();                      /* "8+ years" under a heading */
        if (!near && !item && !alone) continue;
        if (mon) { if (!near || n < 6) continue; n = n / 12; }
        n = Math.floor(n + 0.01); if (n > 20) continue;
        const wish = /\b(?:an asset|preferred|nice to have|a (?:big |strong |definite )?plus|un atout|souhaitable|a bonus)\b/.test(after.slice(0, 110).split(/[,;()]/)[0]) || /\b(?:ideally|idealement|preferably|preferred|nice to have|bonus)\b[^.]{0,40}$/.test(before);
        const wish2 = /^[^,;]{0,80}\((?:an asset|preferable|preferred|atout|un atout|a plus)\)/.test(after);
        if (!wish && !wish2) here.push({ min: n, text: (m[0] + after.slice(0, 45)).trim().slice(0, 70), at: m.index });
      }
      if (!here.length) continue;
      const routes = here.length > 1 && (/\b(?:or|ou) (?:at least |a minimum of |au moins )?$/.test(s.slice(0, here[here.length - 1].at)) || /\b(?:or|ou)\b/.test(s.slice(here[0].at, here[here.length - 1].at)) && /\b(?:degree|bachelor|master|phd|diploma|bs|ms|baccalaureat|maitrise|diplome|equivalent)\b/.test(s));
      const pick = here.reduce((a, b) => ((routes ? b.min < a.min : b.min > a.min) ? b : a));
      if (!best || pick.min > best.min) best = { min: pick.min, text: pick.text };
    }
    return best;
  }
