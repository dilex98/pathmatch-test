"""weights_ahp.py - Skills / Education / Credentials weights from PUBLISHED evidence on how employers judge candidates.

Prof. Ali asked for the 70/20/10 weights to be justified by people who hire. We have no panel of our own yet, so this
is a LITERATURE-DERIVED AHP: no judgement here was given to us by an expert. Each source is treated as one "voice",
its published figures give the ratios S:E, S:C, E:C (only the pairs it covers), and the voices are combined with the
geometric mean (Aczel & Saaty's rule for group AHP) by logarithmic least squares, which allows missing pairs.

Mapping (decided before computing): Skills = job skills AND relevant experience, because the site reads skills from the
experience lines; years of experience alone, salary, grades, health, personality, interview = left out (not scored).
q = quality: 3 choice experiment or meta-analysis, 2 AHP with a real panel of recruiters, 1 opinion survey, or AHP in
one firm / unknown raters.
Second check (Dec 28): two of the first sources, and one AHP, measured the AMOUNT of relevant experience (years), which our
score does not count. By the rule above they should have been left out. MAIN now leaves them out (YEARS_ONLY); the result
with every source is printed too. This correction was made after seeing the first result, so report both.
Run: python3 tools/weights_ahp.py
"""
import itertools, json
import numpy as np

SRC = [  # id, S, E, C (None = not covered), q, group
 ("SHRM recruiter experiment 2022 (n=977)",       33.0, 28.0, 10.0, 3, "experiment"),   # relevant exp / education / credential
 ("Humburg EU employer experiment 2012 (n=903)",  19.9, 25.8+19.3, None, 3, "experiment"),  # relevant exp / field+degree; grades out
 ("Sackett 2022 / Schmidt-Hunter 1998 validity",  0.40, 0.10, None, 3, "meta"),   # job knowledge test / years of education (old value)
 ("ASEE construction recruiters AHP 2022 (n=30)", 28.05+16.06+11.79, None, 8.59, 2, "ahp"),   # no degree criterion (only GPA)
 ("SHRM recruiter ratings 2022 (n=1037)",         83.0, 35.0, 37.0, 1, "survey"),  # last two read off a chart
 ("Indeed Canada employers 2025 (n=252)",         79.0, 55.0, None, 1, "survey"),
 ("Study.com hiring managers 2026",               70.0, 30.0, None, 1, "survey"),
 ("Vietnam logistics AHP (3 raters)",             0.432, 0.187, None, 1, "ahp"),   # skills / knowledge, which includes education
 ("Indonesia firm AHP a (raters unknown)",        0.2740+0.1459, 0.4694, 0.0352, 1, "ahp"),
 ("Indonesia firm AHP b (raters unknown)",        0.30+0.15, None, 0.25, 1, "ahp"),
 ("WEF Future of Jobs 2025, fig 4.12 (1000+)",    81.0, 43.0, 14.0, 1, "survey"),  # work experience / degree / short courses+certificates
 ("Turkey AHP, full-time staff (4 raters)",       0.3505, 0.2372, 0.0421, 2, "ahp"),  # professional experience / education / certifications
]
YEARS_ONLY = {0, 1, 9}  # positions in SRC
STRICT = [s for i, s in enumerate(SRC) if i not in YEARS_ONLY]
PAIRS = [(0, 1), (0, 2), (1, 2)]

def solve(src, qual=True, saaty=False):
    A, b, w = [], [], []
    for s in src:
        v = s[1:4]; pr = [(i, j) for i, j in PAIRS if v[i] and v[j]]
        for i, j in pr:
            r = v[i] / v[j]
            if saaty: r = min(9, max(1, round(r))) if r >= 1 else 1 / min(9, max(1, round(1 / r)))
            row = [0, 0, 0]; row[i] = 1; row[j] = -1
            A.append(row); b.append(np.log(r)); w.append(s[4] if qual else 1)
    A, b, w = np.array(A, float), np.array(b), np.sqrt(np.array(w, float))
    if np.linalg.matrix_rank(A) < 2: return None
    x = np.linalg.lstsq(A * w[:, None], b * w, rcond=None)[0]
    e = np.exp(x); return e / e.sum()

def matrix(src, qual=True):
    M = np.ones((3, 3))
    for i, j in PAIRS:
        L = [(np.log(s[1 + i] / s[1 + j]), s[4] if qual else 1) for s in src if s[1 + i] and s[1 + j]]
        g = np.exp(sum(a * q for a, q in L) / sum(q for _, q in L)); M[i, j] = g; M[j, i] = 1 / g
    return M

def eig(M):
    v, V = np.linalg.eig(M); k = v.real.argmax(); w = np.abs(V[:, k].real); lam = v[k].real
    return w / w.sum(), (lam - 3) / 2 / 0.58

f = lambda w: " / ".join(f"{100*x:4.1f}" for x in w) if w is not None else "not computable"
if __name__ == "__main__":
    print("Ratios per source (S:E, S:C, E:C)")
    for s in SRC:
        v = s[1:4]; print(f"  {s[0]:48}", "  ".join(f"{v[i]/v[j]:5.2f}" if v[i] and v[j] else "  -  " for i, j in PAIRS))
    assert np.allclose(solve([("a",.6,.3,None,3,""),("b",.6,None,.1,1,""),("c",None,.3,.1,2,"")]), [.6,.3,.1])  # finds known weights
    w, cr = eig(matrix(STRICT))
    print(f"\nMAIN (years-only studies left out): least squares {f(solve(STRICT))} | eigenvector {f(w)}  CR {cr:.3f} | equal {f(solve(STRICT, qual=False))}")
    for k in range(len(STRICT)): print(f"     without {STRICT[k][0]:48}", f(solve(STRICT[:k] + STRICT[k+1:])))
    print("\nEVERY SOURCE, with checks 1-8")
    M = matrix(SRC); w, cr = eig(M)
    print("\nCombined matrix\n", M.round(2)); print(f"eigenvector {f(w)}   CR {cr:.3f}")
    print("1  log least squares     ", f(solve(SRC)))
    print("2  equal weight per source", f(solve(SRC, qual=False)))
    print("3  rounded to Saaty 1-9  ", f(solve(SRC, saaty=True)))
    print("4  choice experiments only", f(solve([s for s in SRC if s[5] == "experiment"])))
    print("   surveys only          ", f(solve([s for s in SRC if s[5] == "survey"])))
    print("   AHP studies only      ", f(solve([s for s in SRC if s[5] == "ahp"])))
    print("5  leave one out")
    for k in range(len(SRC)): print(f"     without {SRC[k][0]:48}", f(solve(SRC[:k] + SRC[k+1:])))
    rng = np.random.default_rng(7); B = []
    while len(B) < 10000:
        x = solve([SRC[i] for i in rng.integers(0, len(SRC), len(SRC))])
        if x is not None: B.append(x)
    B = np.array(B); lo, hi = np.percentile(B, [2.5, 97.5], axis=0)
    print("6  bootstrap 95% range   ", " | ".join(f"{n} {100*a:.0f}-{100*b:.0f}" for n, a, b in zip("SEC", lo, hi)))
    print(f"   skills largest in {np.mean(B.argmax(1)==0):.1%} of 10,000 resamples; S>=70 in {np.mean(B[:,0]>=.70):.1%}; E>C in {np.mean(B[:,1]>B[:,2]):.1%}")
    alt = [list(s) for s in SRC]
    a1 = [tuple(s) for s in alt]; a1[1] = (*SRC[1][:1], 19.9 + 25.8, 19.3, *SRC[1][3:])
    print("7a field-of-study match counted as job skill", f(solve(a1)))
    a2 = list(SRC); a2[1] = (*SRC[1][:2], 25.8 + 19.3 + 17.8, *SRC[1][3:])
    print("7b grades counted as education           ", f(solve(a2)))
    a3 = list(SRC); a3[0] = (SRC[0][0], 43.0, *SRC[0][2:]); print("7c extra years counted as skill (SHRM)    ", f(solve(a3)))
    a4 = list(SRC); a4[3] = (SRC[3][0], 11.79 + 28.05, *SRC[3][2:]); print("7d ASEE without vocational experience    ", f(solve(a4)))
    print("7e performance validity left out (what hirers do only)", f(solve([s for s in SRC if s[5] != "meta"])))
    print("7f sources with all three parts only     ", f(solve([s for s in SRC if s[1] and s[2] and s[3]])))
    print("8  single-firm AHPs left out             ", f(solve([s for s in SRC if not (s[5]=='ahp' and s[4]==1)])))
