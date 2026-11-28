#!/usr/bin/env python3
"""Computes every number and figure used in the synthesis manuscript from
evidence.csv (published values, transcribed with location) and
../pilot/final_scored.csv + final_summary.json (the agent-run pilot audit).
Nothing here simulates data. Run:  python3 analyze.py
"""
import csv, json, math, os
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

HERE = os.path.dirname(os.path.abspath(__file__))
PILOT = os.path.join(HERE, "..", "pilot")
OUT = os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)

BLUE, ORANGE, AQUA = "#257de0", "#f47230", "#00b894"
INK, INK2, GRID = "#191919", "#666666", "#e3e3e3"
plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 9, "axes.edgecolor": INK2,
    "axes.labelcolor": INK, "xtick.color": INK2, "ytick.color": INK2,
    "text.color": INK, "axes.spines.top": False, "axes.spines.right": False,
})

ev = list(csv.DictReader(open(os.path.join(HERE, "evidence.csv"))))
def val(study, metric_start):
    for r in ev:
        if r["study"] == study and r["metric"].startswith(metric_start):
            return float(r["value"].split()[0])
    raise KeyError((study, metric_start))

# ------------------------------------------------------------------ strand B: ablation deltas (computed here, not reported by the source)
def edt(model, rubric_or_f1, cfg):
    key = f"Scholar-CS {rubric_or_f1}, {model}"
    for r in ev:
        if r["study"] == "asai2026" and r["metric"] == (key if cfg is None else f"{key} {cfg}"):
            return float(r["value"].split()[0])
    raise KeyError((model, rubric_or_f1, cfg))

abl = {}
for model, comps in (("OS-8B", ["-training", "-reranking", "-feedback", "-attribution"]),
                     ("OS-GPT4o", ["-reranking", "-feedback", "-attribution"])):
    full_r = edt(model, "rubric accuracy", None)
    full_f = edt(model, "citation F1", None)
    abl[model] = {"full": (full_r, full_f), "rows": []}
    for c in comps:
        r = edt(model, "rubric accuracy", c); f = edt(model, "citation F1", c)
        abl[model]["rows"].append(dict(component=c[1:], rubric=r, f1=f,
            d_rubric=round(r - full_r, 1), d_f1=round(f - full_f, 1),
            rel_f1=round(100 * (f - full_f) / full_f, 1)))

src = {}
allr = edt("OS-8B", "rubric accuracy", "OSDS+S2+web"); allf = edt("OS-8B", "citation F1", "OSDS+S2+web")
for name, cfg in (("OSDS only", "OSDS only"), ("S2 only", "S2 only"), ("web only", "web only")):
    r = edt("OS-8B", "rubric accuracy", cfg); f = edt("OS-8B", "citation F1", cfg)
    src[name] = dict(rubric=r, f1=f, d_rubric=round(r - allr, 1), d_f1=round(f - allf, 1))
src["_all_three"] = dict(rubric=allr, f1=allf)

# ------------------------------------------------------------------ pilot
S = json.load(open(os.path.join(PILOT, "final_summary.json")))
pilot_rows = list(csv.DictReader(open(os.path.join(PILOT, "final_scored.csv"))))

res = dict(ablation=abl, sources=src, pilot=S)
json.dump(res, open(os.path.join(OUT, "analysis.json"), "w"), indent=1)

# ------------------------------------------------------------------ Figure 1: pilot outcome by domain
fig, ax = plt.subplots(figsize=(6.4, 2.6), dpi=300)
labels = ["All (n = 50)", "Computer science (n = 25)", "Biomedicine (n = 25)"]
keys = ["all", "CS", "BM"]
y = [2, 1, 0]
for yi, k in zip(y, keys):
    d = S[k]; n = d["n"]; left = 0
    for cnt, col, nm in ((d["VERIFIED"], BLUE, "Verified"), (d["PARTIAL"], AQUA, "Partial"), (d["NOT_FOUND"], ORANGE, "Title not found")):
        if cnt:
            w = 100 * cnt / n
            ax.barh(yi, w, left=left, color=col, height=0.55, edgecolor="white", linewidth=1.2)
            if w >= 6:
                ax.text(left + w / 2, yi, f"{cnt}", ha="center", va="center", color="white", fontsize=9, fontweight="bold")
            else:
                ax.text(left + w / 2, yi + 0.40, f"{cnt}", ha="center", va="bottom", color=INK, fontsize=9)
            left += w
ax.set_yticks(y); ax.set_yticklabels(labels)
ax.set_xlim(0, 100); ax.set_xlabel("Share of generated references (%)")
ax.xaxis.grid(True, color=GRID, linewidth=0.6); ax.set_axisbelow(True)
from matplotlib.patches import Patch
ax.legend(handles=[Patch(color=BLUE, label="Verified"), Patch(color=AQUA, label="Partial (title exists, attribution wrong)"), Patch(color=ORANGE, label="Title not found")],
          loc="upper center", bbox_to_anchor=(0.45, -0.28), ncol=3, frameon=False, fontsize=8)
fig.tight_layout()
fig.savefig(os.path.join(OUT, "fig1_pilot.png")); plt.close(fig)

# ------------------------------------------------------------------ Figure 2: published fabrication/non-verification measures (ranges as reported; measures differ)
rows = [
    ("Xu 2026, 13 LLMs, hallucination rate", val("xu2026", "hallucination rate, lowest"), val("xu2026", "hallucination rate, highest"), None),
    ("Naser 2026, 10 LLMs, fabrication rate", val("naser2026", "fabrication rate, lowest"), val("naser2026", "fabrication rate, highest"), None),
    ("Zhao, Tang & Qian 2026, share unresolved", val("zhaotang2026", "share of citations unresolved, lower"), val("zhaotang2026", "share of citations unresolved, upper"), None),
    ("OpenScholar paper, CS, closed-book LLMs", val("asai2026", "fabricated-title ratio CS, Llama 3.1 70B"), val("asai2026", "fabricated-title ratio CS, Llama 3.1 8B"), None),
    ("OpenScholar paper, biomedicine, closed-book LLMs", val("asai2026", "fabricated-title ratio biomedicine, GPT-4o"), val("asai2026", "fabricated-title ratio biomedicine, Llama 3.1 8B"), None),
    ("OpenScholar paper, OpenScholar-8B (CS, biomed.)", 0.0, 0.0, None),
]
pil = S["all"]
rows.append(("This pilot, not verified (95% Wilson CI)", 100 * pil["not_verified_ci"][0], 100 * pil["not_verified_ci"][1], 100 * pil["not_verified_rate"]))
fig, ax = plt.subplots(figsize=(6.4, 3.4), dpi=300)
n = len(rows)
for i, (lab, lo, hi, pt) in enumerate(rows):
    yi = n - 1 - i
    col = ORANGE if lab.startswith("This pilot") else BLUE
    if hi > lo:
        ax.plot([lo, hi], [yi, yi], color=col, linewidth=2.2, solid_capstyle="round")
    ax.plot([lo], [yi], "o", color=col, markersize=6, markeredgecolor="white", markeredgewidth=1.2)
    if hi > lo:
        ax.plot([hi], [yi], "o", color=col, markersize=6, markeredgecolor="white", markeredgewidth=1.2)
    if pt is not None:
        ax.plot([pt], [yi], "D", color="white", markersize=5, markeredgecolor=col, markeredgewidth=1.4)
    txt = f"{lo:.1f}" if hi == lo else f"{lo:.1f}–{hi:.1f}"
    ax.text(hi + 2.5, yi, txt, va="center", fontsize=8, color=INK)
ax.set_yticks(range(n)); ax.set_yticklabels([r[0] for r in rows][::-1], fontsize=8)
ax.set_xlim(-2, 128); ax.set_xticks(range(0, 101, 20))
ax.set_xlabel("Percent of citations flagged (definition differs by study)")
ax.xaxis.grid(True, color=GRID, linewidth=0.6); ax.set_axisbelow(True)
fig.tight_layout()
fig.savefig(os.path.join(OUT, "fig2_ranges.png")); plt.close(fig)

# ------------------------------------------------------------------ Figure 3: ablation deltas
fig, axes = plt.subplots(1, 2, figsize=(6.4, 2.9), dpi=300, sharey=True)
comps = ["reranking", "feedback", "attribution", "training"]
for ax, key, title in ((axes[0], "d_rubric", "Change in rubric accuracy (points)"), (axes[1], "d_f1", "Change in citation F1 (points)")):
    for j, (model, col, off) in enumerate((("OS-8B", BLUE, -0.19), ("OS-GPT4o", ORANGE, 0.19))):
        for i, c in enumerate(comps):
            row = [r for r in abl[model]["rows"] if r["component"] == c]
            if not row:
                continue
            v = row[0][key]
            ax.barh(i + off, v, height=0.34, color=col, edgecolor="white", linewidth=1.0)
            ax.text(v - 0.6 if key == "d_f1" else v - 0.15, i + off, f"{v:.1f}".replace("-", "\u2212"), va="center", ha="right", fontsize=7.5, color=INK)
    ax.axvline(0, color=INK2, linewidth=0.8)
    ax.set_title(title, fontsize=8.5, color=INK, loc="left")
    ax.xaxis.grid(True, color=GRID, linewidth=0.6); ax.set_axisbelow(True)
axes[0].set_xlim(-8.5, 0.6); axes[1].set_xlim(-26, 1)
axes[0].set_yticks(range(len(comps))); axes[0].set_yticklabels([f"remove {c}" for c in comps], fontsize=8)
axes[0].invert_yaxis()
axes[0].legend(handles=[Patch(color=BLUE, label="OS-8B"), Patch(color=ORANGE, label="OS-GPT4o (no training row)")],
               loc="upper center", bbox_to_anchor=(1.05, -0.2), ncol=2, frameon=False, fontsize=8)
fig.tight_layout()
fig.subplots_adjust(wspace=0.08)
fig.savefig(os.path.join(OUT, "fig3_ablation.png")); plt.close(fig)


# ------------------------------------------------------------------ counts and exploratory test
import collections
res["evidence_counts"] = dict(values=len(ev), sources=len(set(r["study"] for r in ev)),
    by_strand=dict(collections.Counter(r["strand"] for r in ev)),
    sources_by_strand={k: sorted(set(r["study"] for r in ev if r["strand"] == k)) for k in sorted(set(r["strand"] for r in ev))})
def fisher_two_sided(a, b, c, d):
    # table [[a,b],[c,d]]; exact two-sided p by summing hypergeometric probabilities <= observed
    n1, n2, k = a + b, c + d, a + c
    def p(x): return math.comb(n1, x) * math.comb(n2, k - x) / math.comb(n1 + n2, k)
    obs = p(a)
    return sum(p(x) for x in range(max(0, k - n2), min(n1, k) + 1) if p(x) <= obs + 1e-12)
cs, bm = S["CS"], S["BM"]
res["fisher_cs_vs_bm_not_verified"] = fisher_two_sided(cs["PARTIAL"] + cs["NOT_FOUND"], cs["VERIFIED"], bm["PARTIAL"] + bm["NOT_FOUND"], bm["VERIFIED"])
res["scholar_multi_gain"] = round(val("asai2026", "Scholar-Multi coverage, Llama 3.1 8B + OSDS") - val("asai2026", "Scholar-Multi coverage, Llama 3.1 8B no retrieval"), 2)
json.dump(res, open(os.path.join(OUT, "analysis.json"), "w"), indent=1)
print("evidence_counts", res["evidence_counts"]["values"], res["evidence_counts"]["sources"], "fisher p", round(res["fisher_cs_vs_bm_not_verified"], 4), "multi gain", res["scholar_multi_gain"])

print(json.dumps(res["ablation"], indent=1))
print(json.dumps(res["sources"], indent=1))
print("figures written to", OUT)
