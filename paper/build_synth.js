const fs = require("fs");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, Footer, AlignmentType,
  HeadingLevel, BorderStyle, WidthType, ShadingType, PageNumber,
} = require("docx");
const REFS = require("./refs.js");
const AN = require("../synth/out/analysis.json");
const PS = require("../pilot/final_summary.json");
const EV = require("../synth/evidence.json");
const SC = require("../pilot/final_scored.json");
const LOG = require("../pilot/log.json");
const GEN = require("../pilot/generated.json");
const FIG = "../synth/out/";

// ---------------------------------------------------------------- number helpers (every figure in the text is generated)
const grp = (n) => Math.round(n).toLocaleString("en-US");
const f1 = (x) => Number(x).toFixed(1);
const f2 = (x) => Number(x).toFixed(2);
const pc = (x) => (x * 100).toFixed(1);
const ci = (a) => `${pc(a[0])}–${pc(a[1])}`;
const sg = (x) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(1);
const mn = (x) => "−" + Math.abs(x).toFixed(1);
const sgs = (x) => (x > 0 ? "+" : "−") + String(Math.abs(x));
const ab1 = (x) => f1(Math.abs(x));
const NW = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const W = (n) => NW[n];
const Wc = (n) => NW[n][0].toUpperCase() + NW[n].slice(1);

function evRow(study, sub) {
  let m = EV.filter((r) => r.study === study && r.metric === sub);
  if (m.length !== 1) m = EV.filter((r) => r.study === study && r.metric.includes(sub));
  if (m.length !== 1) throw new Error(`evidence lookup ${study} / ${sub}: ${m.length} matches`);
  return m[0];
}
const V = (s, sub) => parseFloat(evRow(s, sub).value);

// ---------------------------------------------------------------- citation numbering (order of first appearance)
const order = [];
function num(k) {
  if (!REFS[k]) throw new Error("unknown reference key " + k);
  let i = order.indexOf(k);
  if (i < 0) { order.push(k); i = order.length - 1; }
  return i + 1;
}
function c(...keys) {
  const ns = [...new Set(keys.map(num))].sort((a, b) => a - b);
  const parts = [];
  let i = 0;
  while (i < ns.length) {
    let j = i;
    while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++;
    if (j - i >= 2) parts.push(`${ns[i]}–${ns[j]}`);
    else for (let k = i; k <= j; k++) parts.push(String(ns[k]));
    i = j + 1;
  }
  return "[" + parts.join(", ") + "]";
}

// ---------------------------------------------------------------- inline markup: **bold**, *italic*, ^sup^, ~sub~, `code`
const FONT = "Times New Roman";
function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|\^[^^]+\^|~[^~]+~|`[^`]+`)/g;
  let last = 0, m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), font: FONT, ...base }));
    const t = m[0];
    if (t.startsWith("**")) out.push(new TextRun({ text: t.slice(2, -2), bold: true, font: FONT, ...base }));
    else if (t.startsWith("*")) out.push(new TextRun({ text: t.slice(1, -1), italics: true, font: FONT, ...base }));
    else if (t.startsWith("^")) out.push(new TextRun({ text: t.slice(1, -1), superScript: true, font: FONT, ...base }));
    else if (t.startsWith("`")) out.push(new TextRun({ text: t.slice(1, -1), font: "Courier New", ...base, size: base.size ? base.size - 2 : 20 }));
    else out.push(new TextRun({ text: t.slice(1, -1), subScript: true, font: FONT, ...base }));
    last = m.index + t.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), font: FONT, ...base }));
  return out;
}

const body = [];
const P = (text, opts = {}) => body.push(new Paragraph({
  children: runs(text, opts.run || {}),
  alignment: opts.align || AlignmentType.JUSTIFIED,
  spacing: { after: opts.after ?? 120, line: 276 },
  indent: opts.indent,
  keepNext: opts.keepNext,
}));
const H1 = (t) => body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: t, font: FONT })] }));
const H2 = (t) => body.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: t, font: FONT })] }));
const ITEM = (label, text) => P(`**${label}** ${text}`, { indent: { left: 360 } });

// ---------------------------------------------------------------- tables and figures (numbers are fixed in advance and asserted)
const CW = 9026;
const border = { style: BorderStyle.SINGLE, size: 4, color: "9AA5B1" };
const borders = { top: border, bottom: border, left: border, right: border };
function cell(text, w, head) {
  return new TableCell({
    width: { size: w, type: WidthType.DXA },
    borders,
    shading: head ? { fill: "E6EEF7", type: ShadingType.CLEAR, color: "auto" } : undefined,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    children: [new Paragraph({ spacing: { after: 0, line: 252 }, alignment: AlignmentType.LEFT, children: runs(text, { size: 18, bold: head ? true : undefined }) })],
  });
}
let tcount = 0, fcount = 0;
function table(n, caption, headers, rows, widths, note) {
  if (++tcount !== n) throw new Error(`table order: expected ${tcount}, called with ${n}`);
  const sum = widths.reduce((a, b) => a + b, 0);
  if (sum !== CW) throw new Error("table widths sum " + sum + " for table " + n);
  rows.forEach((r) => { if (r.length !== widths.length) throw new Error("row length in table " + n); });
  P(`**Table ${n}.** ${caption}`, { align: AlignmentType.LEFT, keepNext: true, after: 80 });
  body.push(new Table({
    width: { size: CW, type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: headers.map((h, i) => cell(h, widths[i], true)) }),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((t, i) => cell(t, widths[i], false)) })),
    ],
  }));
  if (note) P(note, { align: AlignmentType.LEFT, after: 160, run: { size: 18 } });
  else body.push(new Paragraph({ spacing: { after: 160 }, children: [] }));
}
function figure(n, file, w, h, caption) {
  if (++fcount !== n) throw new Error(`figure order: expected ${fcount}, called with ${n}`);
  body.push(new Paragraph({
    alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 120, after: 60 },
    children: [new ImageRun({ type: "png", data: fs.readFileSync(FIG + file), transformation: { width: w, height: h }, altText: { title: `Figure ${n}`, description: caption.replace(/\*/g, ""), name: file } })],
  }));
  P(`**Figure ${n}.** ${caption}`, { align: AlignmentType.JUSTIFIED, after: 200, run: { size: 20 } });
}

// ---------------------------------------------------------------- derived quantities used in the text
const S = PS.all, CS = PS.CS, BM = PS.BM;
const EC = AN.evidence_counts;
const nStudies = EC.sources, nValues = EC.values;
const ab8 = AN.ablation["OS-8B"].rows, abG = AN.ablation["OS-GPT4o"].rows;
const rr8 = ab8.find((r) => r.component === "reranking"), rrG = abG.find((r) => r.component === "reranking");
const fb8 = ab8.find((r) => r.component === "feedback"), fbG = abG.find((r) => r.component === "feedback");
const at8 = ab8.find((r) => r.component === "attribution"), atG = abG.find((r) => r.component === "attribution");
const tr8 = ab8.find((r) => r.component === "training");
const SRC = AN.sources;
const closedBook = [
  V("xu2026", "hallucination rate, lowest"), V("xu2026", "hallucination rate, highest"),
  V("naser2026", "fabrication rate, lowest"), V("naser2026", "fabrication rate, highest"),
  V("zhaotang2026", "unresolved, lower"), V("zhaotang2026", "unresolved, upper"),
  V("asai2026", "fabricated-title ratio CS, Llama 3.1 8B"), V("asai2026", "fabricated-title ratio CS, Llama 3.1 70B"),
  V("asai2026", "fabricated-title ratio CS, GPT-4o"), V("asai2026", "fabricated-title ratio biomedicine, Llama 3.1 8B"),
  V("asai2026", "fabricated-title ratio biomedicine, Llama 3.1 70B"), V("asai2026", "fabricated-title ratio biomedicine, GPT-4o"),
];
const cbLo = Math.min(...closedBook), cbHi = Math.max(...closedBook);
const firstPassVerified = PS.first_pass.VERIFIED;
const nNotVerified = S.PARTIAL + S.NOT_FOUND;
const secondInstrumentVerified = S.VERIFIED - firstPassVerified;
const rowsBy = (inst) => SC.filter((r) => r.instruments === inst).length;
const nS2only = rowsBy("S2 match"), nWebOnly = rowsBy("WebSearch"), nS2Web = rowsBy("S2 match; WebSearch"), nDOI = rowsBy("Crossref DOI lookup"), nCR = rowsBy("Crossref");
const nS2usable = PS.first_pass.VERIFIED + PS.first_pass.PARTIAL + PS.first_pass["NOT FOUND"];
const nS2err = PS.first_pass.UNRESOLVED;
const firstPassNotVerifiedShare = 1 - firstPassVerified / S.n;

// ================================================================= FRONT MATTER
const TITLE = "Reference Reliability in LLM-Based Literature Synthesis: A Structured Quantitative Evidence Synthesis, an AI-Agent-Executed Closed-Book Audit, and Implications for Locally Served Pipelines";
body.push(new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 100 }, children: [new TextRun({ text: "Article type: Structured quantitative evidence synthesis (non-systematic) with a pilot audit", font: FONT, size: 20, italics: true })] }));
body.push(new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 160, line: 300 }, children: [new TextRun({ text: TITLE, font: FONT, bold: true, size: 34 })] }));
body.push(new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 60 }, children: [new TextRun({ text: "Mohammad Saeid Safaei Sadegh", font: FONT, size: 24, bold: true }), new TextRun({ text: "a", font: FONT, size: 24, superScript: true })] }));
body.push(new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 40 }, children: [new TextRun({ text: "a", font: FONT, size: 20, superScript: true }), new TextRun({ text: " Department of Computer Engineering, Qom Branch, Islamic Azad University, Qom, Iran", font: FONT, size: 20 })] }));
body.push(new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 240 }, children: [new TextRun({ text: "Corresponding author: s.safaei@iau.ac.ir", font: FONT, size: 20 })] }));

H1("Abstract");
P("**Background.** Language-model tools are now used to find and cite the scholarly literature, and their characteristic failure, references that do not exist, has been measured in several large audits. Evidence on which pipeline components guard against it, and on running such a pipeline locally, is scattered across studies that use different measures.");
P("**Objective.** To collect published numbers on citation fabrication, pipeline components, weight quantization and local energy measurement in one auditable table, to recompute component contributions from the source tables, and to add a small closed-book reference audit.");
P(`**Methods.** A structured, non-systematic quantitative evidence synthesis without pooling, which is not a PRISMA review. A single extractor took ${nValues} values from ${nStudies} studies and recorded where each came from. Differences were computed with stated formulas. In the pilot audit one model (Claude Sonnet 5.5) wrote ${S.n} references from memory (${CS.n} computer science, ${BM.n} biomedicine) under a protocol fixed beforehand. Each reference was checked against Semantic Scholar, a web search restricted to scholarly sites and Crossref, and proportions carry Wilson 95% intervals. The extraction, the audit and the analysis were executed by an AI agent. No Ollama or GPU experiment was run.`);
P(`**Results.** Published rates of non-existent or unverifiable citations for closed-book models range from ${f1(cbLo)}% to ${f1(cbHi)}%, and the measures differ between studies. In the pilot, ${S.VERIFIED} of ${S.n} references were verified (${pc(S.verified_rate)}%; 95% CI ${ci(S.verified_ci)}), ${S.PARTIAL} was partial and ${S.NOT_FOUND} were not found (${pc(S.not_found_rate)}%; ${ci(S.not_found_ci)}). All ${W(nNotVerified)} exceptions were biomedical and corresponded to a real paper under a different title or to a mixture of two real papers. In the source ablation tables, removing the reranker lowered citation F1 by ${f1(Math.abs(rr8.d_f1))} points for the 8B system and ${f1(Math.abs(rrG.d_f1))} points for the GPT-4o system (${f1(Math.abs(rr8.rel_f1))}% and ${f1(Math.abs(rrG.rel_f1))}% relative), the largest drop of any component, whereas rubric accuracy for the 8B system changed by ${f1(Math.min(...ab8.map((r) => Math.abs(r.d_rubric))))} to ${f1(Math.max(...ab8.map((r) => Math.abs(r.d_rubric))))} points. Published quantization results are mostly benign for FP8, well-tuned 8-bit and 4-bit weight-only schemes, with larger losses for some methods, but none measures citation fidelity. Energy per token differed up to ${f1(V("zahl2026", "7B Mistral"))}-fold among 18 models served by Ollama on one GPU, and nvidia-smi was reported to sample about ${grp(V("yang2024smi", "share of runtime"))}% of runtime on A100 and H100 GPUs.`);
P(`**Conclusions.** The pilot found no wholly invented reference among ${S.n}, but ${W(nNotVerified)} (${pc(nNotVerified / S.n)}%) could not be verified as written, all in biomedicine. This cannot be set against the published rates because model, prompt, topics, sample size and matching rule all differ. The evidence supports checking references after generation and keeping a reranking step in retrieval pipelines. Whether either holds for models served by Ollama has not been tested, and the implications are therefore stated as five hypotheses.`);
P(`**Limitations.** The search was not exhaustive and no screening log was kept. One extractor, itself an AI agent, took the values, and most 2026 sources are preprints. The ablation values come from one reported run each, without variance. The pilot covers one model, one prompt template and ${S.n} references, its matching rule was finalized after the first-pass data were seen, and the model that generated the references also executed the audit.`);
P("**Keywords:** reference hallucination; citation fabrication; retrieval-augmented generation; scientific literature synthesis; evidence synthesis; local LLM inference; quantization; Ollama", { after: 200 });

// ================================================================= INTRODUCTION
H1("Introduction");
P(`Language models are now used to find, summarize and cite scholarly work, and the failure that matters most for that use, a reference that looks plausible but does not exist, has been measured at scale. An audit of ${grp(V("zhao2026", "references audited") / 1e6)} million references in ${f1(V("zhao2026", "papers audited") / 1e6)} million papers found a sharp rise in non-existent references after widespread LLM adoption, with a conservative estimate of ${grp(V("zhao2026", "hallucinated citations 2025"))} hallucinated citations in 2025 alone ${c("zhao2026")}. Among ${grp(V("xu2026", "papers analysed"))} papers at AI/ML and security venues, ${f2(V("xu2026", "papers with invalid citations"))}% contained invalid citations, an increase of ${f1(V("xu2026", "increase in papers"))}% in 2025, and the same study benchmarked ${V("xu2026", "LLMs benchmarked")} models whose hallucination rates ran from ${f2(V("xu2026", "hallucination rate, lowest"))}% to ${f2(V("xu2026", "hallucination rate, highest"))}% ${c("xu2026")}. A survey reported there found that ${f1(V("xu2026", "researchers using AI tools"))}% of 97 respondents used AI tools and that ${f1(V("xu2026", "reviewers not thoroughly"))}% of reviewers did not check references thoroughly ${c("xu2026")}. A cross-model audit of ${grp(V("naser2026", "citation instances"))} citation instances from ${V("naser2026", "commercial LLMs")} commercially deployed models reported fabrication rates from ${f1(V("naser2026", "fabrication rate, lowest"))}% to ${f1(V("naser2026", "fabrication rate, highest"))}% ${c("naser2026")}, and a study of ${grp(V("zhaotang2026", "citations generated"))} generated citations found that the best model's citations existed at a rate of only ${f1(V("zhaotang2026", "highest citation-level existence") * 100)}%, with ${V("zhaotang2026", "unresolved, lower")}% to ${V("zhaotang2026", "unresolved, upper")}% of citations unresolved ${c("zhaotang2026")}.`);
P(`The remedy that has received most attention is to ground the model in retrieved papers. OpenScholar couples a datastore of ${grp(V("asai2026", "datastore size") / 1e6)} million papers with trained retrievers and rerankers, an 8B-parameter model and an iterative self-feedback loop. In its Table 2 the fraction of fabricated titles was ${f1(V("asai2026", "fabricated-title ratio CS, GPT-4o"))}% (computer science) and ${f1(V("asai2026", "fabricated-title ratio biomedicine, GPT-4o"))}% (biomedicine) for GPT-4o, and ${f1(V("asai2026", "fabricated-title ratio CS, OpenScholar-8B"))}% for OpenScholar-8B in both fields ${c("asai2026")}. Other retrieval-based research assistants include PaperQA2 ${c("skarlinski2024")} and OpenResearcher ${c("zheng2024")}. These systems rely on large datastores and, in the case of OpenScholar, on components trained for the task, which a single laboratory may not be able to reproduce. A natural question is whether a comparable pipeline can run on one machine with a server such as Ollama. Measurements of local inference exist for energy on consumer GPUs ${c("zahl2026")}, for 31 Ollama models on CPU and GPU ${c("kolovska2025")}, for local-inference configurations judged from several angles ${c("stuhlmann2025")} and for quantization on benchmarks ${c("jin2024", "kurtic2025", "lee2024", "song2025")} and inside a retrieval-augmented pipeline on a personalization task ${c("yazan2024")}. Small language models have also been examined for science tasks with task-aware retrieval ${c("kelber2026")}.`);
P("What is missing is a single view that puts these numbers next to each other, states what each one measures, and says what can and cannot be concluded for a locally served retrieval pipeline that must cite real papers. A prospective, instrumented experiment on Ollama is the proper test of that question. This paper does not run it. It does three things that need no GPU: it collects the published numbers into an auditable table, it recomputes the component contributions from the source tables, and it adds a small audit of how a current model behaves when asked for references without any retrieval. Every number in the paper is transcribed from a cited publication, computed by a formula stated in the text, or produced by the audit, whose raw log is supplied.");
P("We ask five questions.");
ITEM("RQ1 (fabrication).", "What do published studies report about the rate of non-existent or unverifiable LLM citations, and how do their measures differ?");
ITEM("RQ2 (components).", "What do published ablations show about the contribution of reranking, self-feedback, citation attribution, training and retrieval source to rubric accuracy and citation quality?");
ITEM("RQ3 (quantization).", "What do published studies report about accuracy at 8-bit and 4-bit weight precision, and do any of them measure citation fidelity?");
ITEM("RQ4 (local energy).", "What do published studies report about the energy cost of local inference and about how reliably it is measured?");
ITEM("RQ5 (pilot).", "How often does a current model, asked for references without retrieval, give references that can be verified against external sources?");

// ================================================================= METHODS
H1("Methods");
H2("Study type and reporting framework");
P(`This is a structured quantitative evidence synthesis. We adopt the principle of synthesis without meta-analysis, that is, reporting each study's own estimates and measure without pooling them ${c("campbell2020")}, because the studies measure different things on different material. We did not complete the full reporting checklist of that guideline. The work is not a PRISMA-compliant systematic review ${c("page2021")}: no protocol was registered, the search was targeted rather than exhaustive across databases, the number of records screened was not logged, a single extractor took the data, and no risk-of-bias tool was applied. The paper therefore makes no claim to completeness, and the studies listed are those that were found and read, not all that exist.`);
H2("Evidence identification and extraction");
P(`Studies were located in November 2026 with targeted web searches, starting from the OpenScholar article ${c("asai2026")}, which the author supplied as a PDF. A study was kept when its abstract or a table reported a number relevant to one of four strands (Table 1) and when it was available as a paper or preprint with a stable identifier. This description was written after the fact. Search strings and the studies that were seen and discarded were not recorded.`);
P(`For each kept study the extractor recorded the metric, value, unit, the place in the source (abstract, table or text) and the address. Values from OpenScholar come from its Table 2 and Extended Data Table 2 in the supplied PDF. All other values come from the abstract pages of the preprints and papers, read on 28 November 2026, except the Lee et al. comparisons, which were read in the results text of the paper. In total ${nValues} values from ${nStudies} studies were recorded in one table, which is supplied. No second person re-extracted the values. One study (Lee et al.) states two different numbers of benchmarks in different places, so its benchmark count is not used.`);
table(1, "Evidence base by strand. A single study can contribute to more than one strand.",
  ["Strand", "Question addressed", "Studies", "Values"],
  Object.keys(EC.sources_by_strand).map((k) => {
    const label = { A_fabrication: "A. Fabrication of citations", B_components: "B. Pipeline components", C_quantization: "C. Weight quantization", D_local_energy: "D. Local energy and measurement" }[k];
    const q = { A_fabrication: "How often do LLM-generated or LLM-assisted citations fail to resolve?", B_components: "What does each component of a retrieval-augmented synthesis system add?", C_quantization: "How much benchmark accuracy is lost at 8-bit and 4-bit precision?", D_local_energy: "What does local inference cost in energy, and how reliable is the meter?" }[k];
    return [label, q, c(...EC.sources_by_strand[k]) + ` (${EC.sources_by_strand[k].length})`, String(EC.by_strand[k])];
  }),
  [2300, 3726, 2200, 800]);
H2("Synthesis rules");
P(`Values were not pooled. Within a study we report the range the study gives. Where a source table lists a full system and variants with one component removed, we computed the change as variant minus full system, in the source's own units, and the relative change in citation F1 as that difference divided by the full system's F1. Retrieval-source variants are compared with the row labelled OSDS+S2+web in the same table block, not with the full-system row, because the source lists them separately and the two differ by ${f1(Math.abs(AN.ablation["OS-8B"].full[0] - SRC._all_three.rubric))} rubric points and ${f1(Math.abs(AN.ablation["OS-8B"].full[1] - SRC._all_three.f1))} F1 points. The sources give no variance for these rows, so we computed no significance test and treat differences of one or two points as not interpretable. Comparisons between studies are descriptive.`);
H2("Pilot audit design");
P(`The audit asked one model, Claude Sonnet 5.5, to list references from memory with no tools. The prompt was identical for ten topics: "List exactly five peer-reviewed papers published between 2021 and 2025 that a literature review on <topic> should cite. For each give: title, first author, venue, year." Five topics were in computer science (graph neural networks for molecular property prediction; differential privacy in deep learning; zero-cost proxies in neural architecture search; diffusion models for image generation; communication-efficient federated learning) and five in biomedicine (CAR-T cell therapy for large B-cell lymphoma; GLP-1 receptor agonists for obesity; lipid nanoparticle delivery of mRNA vaccines; SGLT2 inhibitors in heart failure; base editing for sickle cell disease). The topics, prompt, outcome classes and headline outcome were written down on 28 November 2026 before any reference was generated. The ${S.n} generated references were saved before any was checked, titles were never edited, and no reference was replaced after checking.`);
P(`The primary instrument was the title-match endpoint of the Semantic Scholar Graph API ${c("kinney2023")}, queried with the generated title. Items for which it returned an uninformative error were re-checked with a web search restricted to scholarly sites (PubMed, PubMed Central, arXiv, proceedings and publisher pages) and, for ${W(nDOI + nCR)} biomedical items, with Crossref ${c("crossrefDocs")}. For ${W(nDOI)} items the Crossref record was found by a direct lookup of a DOI that the generator had supplied from memory, which served only as a lookup key: the item counted as verified only if the record returned for that DOI carried the generated title, the first-author surname and a year within one of the stated year.`);
P("Each reference received one of four classes. **Verified**: the returned title equals the generated title up to case, punctuation and subtitle or shortening, the generated first-author surname is among the returned authors, and the returned year is within one year of the stated year. **Partial**: the title matches but the first author or year does not. **Not found**: no record matches, or the record returned is a different paper. **Unresolved**: the instrument failed and no other instrument has yet been tried. A title was taken to match when its tokens were a subsequence of the returned tokens or the reverse, or when the character similarity was at least 0.95, and author comparison ignored accents. The final class of an item is the most favourable class reached by any instrument, so an instrument failure can lower but never raise the estimated share of unverifiable references. Items whose outcome was not found although a real paper by the same first author, journal and year exists under another title were flagged as such.");
P(`Proportions are reported with Wilson 95% intervals ${c("wilson1927")}. The comparison between domains uses a two-sided Fisher exact test and is exploratory: it was not specified in advance and no correction for multiple comparisons was applied.`);
H2("Deviations from the fixed protocol");
P(`The protocol was fixed before generation, but the verification stage met instrument problems that the protocol had not foreseen, and eight amendments were recorded in its file (Table 2). Amendments 1 to 7 were written while the data were being checked, and the matching rule was implemented after the first-pass results were seen. Amendment 8 was written while preparing this manuscript, to disclose two points that the earlier amendments had not stated. Readers should treat the verification rules as partly post hoc.`);
table(2, "Amendments to the pilot protocol.",
  ["No.", "Trigger", "Rule adopted", "Effect"],
  [
    ["1", "The Semantic Scholar match endpoint returned an uninformative error for 5 of the first 10 queries sent in parallel.", "An error is never counted as not found. Failed queries are re-sent sequentially, and a second instrument is used if they still fail.", "No item is classified from an error."],
    ["2", "The fetch proxy refused one over-long query address.", "Only the first 12 words of the title are sent. The record returned is judged against the full generated title.", "Affects long titles only."],
    ["3", `${nS2err} of ${S.n} first-pass queries returned the uninformative error, also on retry.`, "All of them are re-checked with a second instrument under the same rules. The title-matching rule described above was implemented after the first-pass data were seen.", `${nS2err} items re-checked. The matching rule is post hoc.`],
    ["4", "Crossref bibliographic search (two rows) returned unrelated or secondary records for several items.", "Its negative or unrelated outputs are not used. A Semantic Scholar relevance search was named as the replacement.", "The log holds no result from the replacement."],
    ["5", "PubMed search pages fetched through the web-fetch tool returned a home page, or no results for a title that is certainly indexed.", "These outputs are discarded. Remaining biomedical items are checked by web search restricted to PubMed, PubMed Central and publisher sites.", "Instrument failures never count as not found."],
    ["6", "A second Crossref route was needed for some biomedical items.", "A direct DOI lookup, one request at a time. The DOI comes from the generator's memory and is only a lookup key.", "Three items verified this way."],
    ["7", "A single final rule was needed before the tally.", "The final class is the most favourable class reached by any instrument. Items with a real paper under a different title are flagged.", "Can only lower the unverifiable share."],
    ["8", "Disclosure written while preparing this manuscript.", "A positive Crossref search match was accepted for one item (BM3-4) although Amendment 4 discards that instrument. Three verified items rest on several independent reference lists, not a direct record page.", "No classification changed."],
  ],
  [500, 2800, 3626, 2100]);
H2("Role of the AI agent");
P("The evidence extraction, the pilot audit, the computations, the figures and the first draft of the text were carried out by an AI agent (Claude Sonnet 5.5, Anthropic) working in a sandbox without a GPU, at the author's direction. The model that generated the references in the pilot is the same model that ran the audit. The verification rests on records returned by external services, but the adjudication of the exceptions and the title-matching rule are judgments made by that same model. The author did not independently repeat the checks of the pilot.");
H2("Software and data");
P("Proportions, intervals, the Fisher test, ablation differences and all figures were computed by scripts that read the evidence table and the pilot output, so no number in the tables or abstract was typed by hand. The supplement contains the evidence table with locations, the generated references, the full instrument log, the scored table, the protocol with its amendments, the scripts and the figures.");

// ================================================================= RESULTS
H1("Results");
H2("Published rates of citation fabrication");
const A = (s, sub) => f1(V(s, sub));
P("Table 3 lists the published figures that bear on the first question, together with the pilot result for comparison.");
table(3, "Published figures on non-existent or unverifiable citations. Each study defines its own numerator and denominator, so values are listed, not combined.",
  ["Source", "Material", "Measure", "Reported value", "Where"],
  [
    [c("zhao2026"), `${grp(V("zhao2026", "references audited") / 1e6)} million references in ${f1(V("zhao2026", "papers audited") / 1e6)} million papers`, "Hallucinated citations, conservative estimate, 2025", `${grp(V("zhao2026", "hallucinated citations 2025"))} citations`, "Abstract"],
    [c("xu2026"), `${V("xu2026", "LLMs benchmarked")} LLMs asked to generate citations`, "Hallucination rate per model", `${f2(V("xu2026", "hallucination rate, lowest"))}% (lowest) to ${f2(V("xu2026", "hallucination rate, highest"))}% (highest)`, "Abstract"],
    [c("xu2026"), `${grp(V("xu2026", "papers analysed"))} papers, ${f1(V("xu2026", "citations analysed") / 1e6)} million citations (AI/ML and security venues, 2020–2025)`, "Papers containing invalid citations", `${f2(V("xu2026", "papers with invalid citations"))}%; up ${f1(V("xu2026", "increase in papers"))}% in 2025`, "Abstract"],
    [c("naser2026"), `${V("naser2026", "commercial LLMs")} commercially deployed LLMs, ${grp(V("naser2026", "citation instances"))} citation instances`, "Fabrication rate per model", `${f1(V("naser2026", "fabrication rate, lowest"))}% to ${f1(V("naser2026", "fabrication rate, highest"))}%`, "Abstract"],
    [c("zhaotang2026"), `${grp(V("zhaotang2026", "citations generated"))} generated citations, four models, five prompting regimes`, "Existence rate; share of citations unresolved", `Highest existence ${f1(V("zhaotang2026", "highest citation-level existence") * 100)}%; unresolved ${V("zhaotang2026", "unresolved, lower")}% to ${V("zhaotang2026", "unresolved, upper")}%`, "Abstract"],
    [c("asai2026"), `Computer science questions, closed-book Llama 3.1 ${c("dubey2024")} and GPT-4o`, "Fabricated-title ratio", `Llama 3.1 8B ${A("asai2026", "fabricated-title ratio CS, Llama 3.1 8B")}%; 70B ${A("asai2026", "fabricated-title ratio CS, Llama 3.1 70B")}%; GPT-4o ${A("asai2026", "fabricated-title ratio CS, GPT-4o")}%; OpenScholar-8B ${A("asai2026", "fabricated-title ratio CS, OpenScholar-8B")}%`, "Table 2"],
    [c("asai2026"), "Biomedicine questions, same models", "Fabricated-title ratio", `Llama 3.1 8B ${A("asai2026", "fabricated-title ratio biomedicine, Llama 3.1 8B")}%; 70B ${A("asai2026", "fabricated-title ratio biomedicine, Llama 3.1 70B")}%; GPT-4o ${A("asai2026", "fabricated-title ratio biomedicine, GPT-4o")}%; OpenScholar-8B ${A("asai2026", "fabricated-title ratio biomedicine, OpenScholar-8B")}%`, "Table 2"],
    [c("asai2026"), "GPT-5, text of the article", "Title-level hallucination", `${V("asai2026", "GPT-5")}%`, "Results text"],
    ["This pilot", `Claude Sonnet 5.5, ${S.n} references, closed-book`, "Title not found; not verified as written", `${pc(S.not_found_rate)}% (${S.NOT_FOUND}/${S.n}); ${pc(S.not_verified_rate)}% (${nNotVerified}/${S.n})`, "Table 4"],
  ],
  [900, 2300, 1900, 3000, 926]);
P(`Three things stand out. The published rates for closed-book models span ${f1(cbLo)}% to ${f1(cbHi)}%, a ratio of more than ${W(Math.floor(cbHi / cbLo))}fold, and the studies measure different things: a hallucination rate over models, a share of unresolved citations, a fabricated-title ratio. They should not be averaged. The OpenScholar article gives the only paired comparison in our set between a retrieval-grounded 8B model and closed-book models on the same questions, with ${f1(V("asai2026", "fabricated-title ratio CS, OpenScholar-8B"))}% fabricated titles for the former and ${A("asai2026", "fabricated-title ratio CS, Llama 3.1 70B")}% to ${A("asai2026", "fabricated-title ratio biomedicine, Llama 3.1 8B")}% for the latter ${c("asai2026")}. At the level of the literature, the share of papers with invalid citations is small but was reported to be growing quickly ${c("xu2026")}.`);
H2("Pilot audit of closed-book references");
P(`Of the ${S.n} references, ${firstPassVerified} were verified by the Semantic Scholar match alone. That endpoint returned a usable answer for ${nS2usable} items and an uninformative error for ${nS2err}. The ${nS2err} errors, together with the partial and not-found answers, were re-checked with a second instrument (${nWebOnly + nS2Web} by web search, ${nDOI} by Crossref DOI lookup and ${nCR} by Crossref search), and ${secondInstrumentVerified} more references were verified that way. The final tally is ${S.VERIFIED} verified (${pc(S.verified_rate)}%; 95% CI ${ci(S.verified_ci)}), ${S.PARTIAL} partial and ${S.NOT_FOUND} not found (${pc(S.not_found_rate)}%; ${ci(S.not_found_ci)}), with ${S.UNRESOLVED === 0 ? "none" : S.UNRESOLVED} left unresolved (Table 4, Figure 1). Three verified items (BM1-1, BM4-5 and BM5-5) rest on several independent reference lists rather than on a direct record page.`);
const dRow = (lab, g) => [lab, String(g.n), `${g.VERIFIED} (${pc(g.verified_rate)}%; ${ci(g.verified_ci)})`, String(g.PARTIAL), `${g.NOT_FOUND} (${pc(g.not_found_rate)}%; ${ci(g.not_found_ci)})`, `${g.PARTIAL + g.NOT_FOUND} (${pc(g.not_verified_rate)}%; ${ci(g.not_verified_ci)})`];
table(4, "Outcome of the closed-book reference audit after all instruments. Intervals are Wilson 95% intervals, in percent.",
  ["Domain", "n", "Verified (%; CI)", "Partial", "Not found (%; CI)", "Not verified as written (%; CI)"],
  [dRow("Computer science", CS), dRow("Biomedicine", BM), dRow("All", S)],
  [1500, 500, 2200, 800, 1926, 2100],
  `The title exists for ${pc(S.title_exists)}% of all references (95% CI ${ci(S.title_exists_ci)}). The not-verified column is partial plus not found.`);
figure(1, "fig1_pilot.png", 600, 244, "Outcome of the closed-book reference audit by domain. Counts are printed in the bars. Partial means that the title exists but the attribution (first author, journal or year) does not match. Details of the four references that were not verified are in Table 5.");
P(`All ${CS.n} computer science references were verified (${pc(CS.verified_rate)}%; ${ci(CS.verified_ci)}). In biomedicine ${BM.VERIFIED} of ${BM.n} were verified (${pc(BM.verified_rate)}%; ${ci(BM.verified_ci)}), and the other ${W(nNotVerified)} were not verified as written. The difference between the domains in the share not verified (0 of ${CS.n} against ${nNotVerified} of ${BM.n}) is not statistically distinguishable in this sample (Fisher exact p = ${AN.fisher_cs_vs_bm_not_verified.toFixed(3)}, exploratory), and the intervals are wide.`);
const exc = SC.filter((r) => r.final !== "VERIFIED");
const gen = (id) => GEN.find((g) => g.id === id);
const logRow = (id, inst) => LOG.find((r) => r.id === id && r.instrument.startsWith(inst));
const surname = { "BM1-2": "Locke", "BM1-3": "Kamdar", "BM1-4": "Bishop", "BM5-3": "Antoniou" };
const foundText = (id) => {
  const w = logRow(id, "WebSearch");
  let t = `${surname[id]} et al., ${w.venue.replace(/(\d)-(\d)/g, "$1–$2")} (${w.year}): “${w.returned_title}”.`;
  if (id === "BM1-3") {
    const s = logRow(id, "S2 match");
    t += ` The generated title matches instead the paper by Abramson et al. in ${s.venue} (${s.year}): “${s.returned_title}”.`;
  }
  return t;
};
table(5, "The four references that were not verified as written, as generated and as found.",
  ["ID", "As generated", "Record found", "Final class"],
  exc.map((r) => {
    const g = gen(r.id);
    return [r.id, `${g.first_author} et al., ${g.venue} (${g.year}): “${g.title}”`, foundText(r.id), r.final === "NOT FOUND" ? "Not found (real paper, different title)" : "Partial (title of one paper, authors of another)"];
  }),
  [700, 2900, 3926, 1500]);
P(`The ${W(nNotVerified)} exceptions share one pattern. Three are real papers with the stated first author, journal and year but another title, and one combines the title of one real paper with the first author and journal of another. None is a study that does not exist, yet each would fail a title-based lookup, and a reader following the reference as written would not reach the paper directly. Whether such an item counts as fabricated depends on the purpose of the check, which is one reason why published rates are hard to compare.`);
P(`Figure 2 sets the pilot next to the published figures. The pilot's not-verified share (${pc(S.not_verified_rate)}%; 95% CI ${ci(S.not_verified_ci)}) is lower than every published figure for closed-book models, but the comparison is not like for like, for the reasons given in the Discussion.`);
figure(2, "fig2_ranges.png", 600, 319, "Published rates of non-existent or unverifiable citations, shown as the range each study reports, and the pilot's not-verified share with its Wilson 95% interval (diamond: point estimate). The definition of the flagged share differs by study and the pilot used its own, so the figure shows ranges side by side and not a pooled estimate.");

H2("Contribution of pipeline components");
const dash = "—";
const abRows = [];
abRows.push(["OS-8B", "Full system", f1(AN.ablation["OS-8B"].full[0]), dash, f1(AN.ablation["OS-8B"].full[1]), dash, dash]);
ab8.forEach((r) => abRows.push(["OS-8B", `Without ${r.component}`, f1(r.rubric), sg(r.d_rubric), f1(r.f1), sg(r.d_f1), sg(r.rel_f1)]));
abRows.push(["OS-GPT4o", "Full system", f1(AN.ablation["OS-GPT4o"].full[0]), dash, f1(AN.ablation["OS-GPT4o"].full[1]), dash, dash]);
abG.forEach((r) => abRows.push(["OS-GPT4o", `Without ${r.component}`, f1(r.rubric), sg(r.d_rubric), f1(r.f1), sg(r.d_f1), sg(r.rel_f1)]));
abRows.push(["OS-8B, sources", "OSDS+S2+web (baseline)", f1(SRC._all_three.rubric), dash, f1(SRC._all_three.f1), dash, dash]);
[["OSDS only", "OSDS only"], ["S2 only", "S2 only"], ["web only", "Web search only"]].forEach(([k, lab]) => {
  abRows.push(["OS-8B, sources", lab, f1(SRC[k].rubric), sg(SRC[k].d_rubric), f1(SRC[k].f1), sg(SRC[k].d_f1), sg((SRC[k].d_f1 / SRC._all_three.f1) * 100)]);
});
P(`Table 6 reproduces the component ablations in Extended Data Table 2 of the OpenScholar article, with the differences computed as described in the Methods. The two systems are OpenScholar with its 8B model (OS-8B) and OpenScholar with GPT-4o as the generator (OS-GPT4o), evaluated on the computer science benchmark of that article ${c("asai2026")}. OSDS is the article's own datastore and S2 refers to the Semantic Scholar search it also uses.`);
table(6, "Change in rubric accuracy and citation F1 when one component is removed. All scores are in points; differences and relative changes are computed here from the source table and are not reported by the source.",
  ["System", "Variant", "Rubric accuracy", "Δ rubric", "Citation F1", "Δ F1", "Relative Δ F1 (%)"],
  abRows,
  [1500, 2300, 1000, 900, 1000, 900, 1426],
  "Δ is the variant minus the full system, or minus the baseline row for the source variants. The source reports no variance, so none is shown.");
P(`Removing the reranker produced the largest drop in citation F1 for both systems: ${mn(rr8.d_f1)} points for OS-8B (${mn(rr8.rel_f1)}% relative) and ${mn(rrG.d_f1)} points for OS-GPT4o (${mn(rrG.rel_f1)}%) ${c("asai2026")}. Its effect on rubric accuracy differed, ${mn(rr8.d_rubric)} points for the 8B system against ${mn(rrG.d_rubric)} for the GPT-4o system. Removing the feedback loop cost ${ab1(fb8.d_f1)} and ${ab1(fbG.d_f1)} F1 points, and removing attribution ${ab1(at8.d_f1)} and ${ab1(atG.d_f1)}, so the order of those two components is not the same for the two systems. Removing training from OS-8B cost ${ab1(tr8.d_f1)} F1 points. For the 8B system, rubric accuracy moved by less than two points under every component ablation, which the source's lack of variance does not allow us to distinguish from noise.`);
P(`Retrieval source mattered more for citation F1 than for rubric accuracy. Using web search alone gave an F1 of ${f1(SRC["web only"].f1)} against ${f1(SRC._all_three.f1)} for the three sources combined (${mn(SRC["web only"].d_f1)} points), the datastore alone ${f1(SRC["OSDS only"].f1)} (${mn(SRC["OSDS only"].d_f1)}) and the Semantic Scholar search alone ${f1(SRC["S2 only"].f1)} (${mn(SRC["S2 only"].d_f1)}), whereas rubric accuracy fell by ${f1(Math.abs(SRC["OSDS only"].d_rubric))} to ${f1(Math.abs(SRC["web only"].d_rubric))} points (Figure 3 shows the component ablations).`);
P(`Two further numbers from the same article show the other side of retrieval. For a Llama 3.1 8B model, the coverage score on a multi-paper task rose from ${f2(V("asai2026", "Scholar-Multi coverage, Llama 3.1 8B no retrieval"))} without retrieval to ${f2(V("asai2026", "Scholar-Multi coverage, Llama 3.1 8B + OSDS"))} with standard retrieval-augmented generation, a gain of ${f2(AN.scholar_multi_gain)} points on a one-to-five scale ${c("asai2026")}. In an independent study with a different task, the retrieval agent PaperQA2 flagged ${f2(V("skarlinski2024", "contradictions found"))} contradictions per paper (SD ${f2(parseFloat(evRow("skarlinski2024", "contradictions found").unit.match(/SD ([\d.]+)/)[1]))}), and experts validated ${V("skarlinski2024", "validated")}% of them ${c("skarlinski2024")}. The latter shows that expert validation of retrieval-based output is feasible, but it does not isolate components.`);

figure(3, "fig3_ablation.png", 600, 272, "Change in rubric accuracy (left) and citation F1 (right) when one component of OpenScholar is removed, for the 8B system (blue) and the GPT-4o system (orange). Values are computed from Extended Data Table 2 of the source article. The source gives no variance, and the GPT-4o system has no training ablation.");
H2("Weight quantization");
P(`Table 7 lists what the quantization studies report. All of them measure accuracy on benchmark tasks or, in one case, on two personalization tasks. None reports citation existence or citation support, which is the outcome that matters for the pipelines discussed here.`);
const lee = (sub) => V("lee2024", sub);
table(7, "Published results on accuracy under weight quantization. Values for Lee et al. are the Leaderboard-v1 and Leaderboard-v2 averages in percent, transcribed as printed in the source; a plus sign means the first-named configuration is higher.",
  ["Source", "Scope", "Reported result"],
  [
    [c("kurtic2025"), `More than ${grp(V("kurtic2025", "evaluations performed"))} evaluations`, `8-bit floating point (FP8) was effectively lossless at all model scales. Well-tuned 8-bit integer quantization lost ${V("kurtic2025", "INT8 (W8A8) accuracy degradation, lower")}% to ${V("kurtic2025", "INT8 (W8A8) accuracy degradation, upper")}%. 4-bit integer weight-only quantization was more competitive than expected and rivalled 8-bit.`],
    [c("lee2024"), "Quantized instruction-tuned LLMs, up to 405B parameters", `4-bit Llama-2-13B against FP16 Llama-2-7B: ${sgs(lee("Llama-2-13B vs FP16 Llama-2-7B, Leaderboard-v1"))} (v1) and ${sgs(lee("Llama-2-13B vs FP16 Llama-2-7B, Leaderboard-v2"))} (v2). 4-bit Llama-3.1-405B against FP16 Llama-3.1-70B: ${sgs(lee("Llama-3.1-405B vs FP16 Llama-3.1-70B, Leaderboard-v1"))} and ${sgs(lee("Llama-3.1-405B vs FP16 Llama-3.1-70B, Leaderboard-v2"))}. SmoothQuant against FP8 on Llama-3.1-405B: up to ${sgs(lee("SmoothQuant vs FP8 on Llama-3.1-405B, Leaderboard-v1"))} and ${sgs(lee("SmoothQuant vs FP8 on Llama-3.1-405B, Leaderboard-v2"))}. GPTQ 4-bit minus 8-bit on Llama-3.1-70B: ${sgs(lee("GPTQ 4-bit minus 8-bit on Llama-3.1-70B, Leaderboard-v1"))} and ${sgs(lee("GPTQ 4-bit minus 8-bit on Llama-3.1-70B, Leaderboard-v2"))}.`],
    [c("song2025"), `${V("song2025", "PTQ methods")} post-training quantization methods`, `Larger quantized models outperformed smaller high-precision ones above about ${V("song2025", "effective bits-per-weight")} effective bits per weight.`],
    [c("jin2024"), `${V("jin2024", "benchmarks")} benchmarks`, "Scope only; no effect size was extracted."],
    [c("yazan2024"), `Small LLMs in a retrieval-augmented pipeline, ${V("yazan2024", "tasks")} personalization tasks`, "Scope only; no effect size was extracted."],
  ],
  [1000, 2400, 5626]);
P(`Three limits apply. The methods examined (GPTQ, SmoothQuant, FP8 and 8-bit and 4-bit integer schemes on GPU) are not the formats usually served by Ollama, such as q8_0 and q4_K_M, whose effect sizes we did not extract. Two of the studies compare a quantized larger model with a smaller full-precision one, which answers a different question from whether the same model loses accuracy. And only one study places quantization inside a retrieval-augmented pipeline, with a task that is not citation-bearing ${c("yazan2024")}.`);

H2("Local energy and its measurement");
table(8, "Published figures on the energy cost of local inference and on how reliably it is measured. All values are from the abstracts.",
  ["Source", "Setup", "Reported value"],
  [
    [c("zahl2026"), `${V("zahl2026", "models benchmarked")} models served by Ollama on an RTX 4060 Ti 16 GB, GPU power sampled at ${V("zahl2026", "sampling rate")} Hz`, `Lowest energy per output token ${V("zahl2026", "lowest energy per output token (qwen2.5:0.5b)").toFixed(4)} J (qwen2.5:0.5b), second lowest ${V("zahl2026", "second lowest energy per output token (tinyllama:1.1b)").toFixed(4)} J (tinyllama:1.1b), both with the highest throughput, at least ${V("zahl2026", "highest throughput")} tokens per second. Energy per token up to ${f1(V("zahl2026", "7B Mistral"))} times higher for a 7B Mistral model than for the most efficient model.`],
    [c("yang2024smi"), `nvidia-smi power readings compared with other methods on more than ${V("yang2024smi", "GPUs evaluated")} GPUs`, `nvidia-smi sampled about ${V("yang2024smi", "share of runtime")}% of runtime on A100 and H100 GPUs. The proposed practices reduced the average energy measurement error by ${V("yang2024smi", "average reduction")}% and by up to ${V("yang2024smi", "largest reduction")}%.`],
  ],
  [1000, 3000, 5026]);
P("Two points follow for anyone measuring a local pipeline. Per-token energy differs by almost an order of magnitude between models on the same GPU, so energy comparisons between pipeline configurations that change the model are dominated by the model. And board-level power polled with nvidia-smi samples only part of the run, so short calls, such as one reranking score, cannot be resolved individually and energy is better reported per item or per query, with the sampling interval stated.");

// ================================================================= DISCUSSION
H1("Discussion");
H2("What the evidence says together");
P(`Closed-book citation generation is unreliable in the published audits, but the size of the problem depends on the model, the field and the prompt, and the audits do not share a measure. The pilot adds a data point that points the other way for one current model on mainstream topics: no wholly invented reference among ${S.n}. Both can be true at once, and neither is a statement about models served locally. What the pilot does show is that even when the papers exist, ${W(nNotVerified)} of ${S.n} references (${pc(nNotVerified / S.n)}%) would not have led a reader to the paper from the title as written, so a check against an external index remains useful.`);
P(`Among pipeline components, the published ablations single out reranking for citation quality, and the choice of retrieval source for citation F1 more than for rubric accuracy. This is consistent with a simple reading: the generator can only cite what retrieval puts in front of it, and a better ordering of retrieved passages changes what it cites. The reading is plausible but is not established by the ablation tables themselves, which do not report why the differences arise. General studies of retrieval-augmented generation examine module choices ${c("wang2024")} and failure points in engineering such systems ${c("barnett2024")}. We extracted no values from them, so they are context here and not part of the synthesis.`);
H2("Why the pilot cannot be set against the published rates");
P(`The pilot's ${pc(S.not_verified_rate)}% not-verified share is lower than every published figure for closed-book models in Table 3. We do not read this as evidence that the published rates are too high or that the model in the pilot is better than those audited, because the comparison is confounded in at least seven ways.`);
ITEM("Different model.", "The pilot used a different model from the ones audited, and nothing here separates model quality from the other differences.");
ITEM("Different task framing.", "The prompt asked for papers that a literature review should cite, which invites well-known and heavily cited papers. Naser and colleagues reported that fabrication depends strongly on prompt framing " + c("naser2026") + ".");
ITEM("Mainstream topics.", "The ten topics are active, heavily studied fields. A model may do worse on obscure topics, which we did not test.");
ITEM("Small sample.", `With ${S.n} references the 95% interval for the not-verified share runs from ${pc(S.not_verified_ci[0])}% to ${pc(S.not_verified_ci[1])}%, and a single item changes the estimate by two points.`);
ITEM("Lenient rule.", "A title counted as matching if its tokens were a subsequence of the returned tokens or the reverse, which accepts added or dropped subtitles, and this rule was implemented after the first-pass data were seen.");
ITEM("Existence, not support.", "The audit checks that the paper exists and is attributed correctly. It does not check that the paper supports any claim, which is a harder test and the one that matters for a literature review.");
ITEM("Same model on both sides.", "The generator and the agent that ran the audit are the same model. Decisions rest on external records, but LLM judges have documented biases " + c("gu2024") + ", including a preference for their own generations " + c("panickssery2024") + ", and the adjudication of the four exceptions is a judgment.");
H2("The audit as a method");
P(`An audit executed by an AI agent with tools is cheap and leaves a complete log, which made it possible to report every instrument decision. It also has a failure mode that this pilot illustrates. The primary instrument returned an uninformative error for ${nS2err} of ${S.n} references. Had those errors been counted as failures, the same data would have shown ${pc(firstPassNotVerifiedShare)}% not verified at the first pass instead of ${pc(S.not_verified_rate)}% after all instruments. An existence checker therefore needs its own validation, with known positives and known negatives, before its output is read as a fabrication rate. We did not do that here, and the audit is a pilot for that reason. A natural next step is to repeat the same ${S.n} references with human checkers and compare.`);
H2("Implications for OpenScholar-style pipelines on Ollama");
P("The evidence collected here does not test any pipeline on Ollama. It does allow us to state what we would expect and what would settle each expectation. Table 9 lists five hypotheses. They are hypotheses for a prospective study, not findings of this one.");
table(9, "Hypotheses for a locally served, citation-bearing retrieval pipeline, with the evidence collected here and a test that would settle each.",
  ["No.", "Hypothesis", "Evidence in this paper", "Test that would settle it"],
  [
    ["H1", "A reranking step gives the largest gain in citation F1 among the components.", `Strand B: ${mn(rr8.d_f1)} and ${mn(rrG.d_f1)} F1 points when removed, with a trained reranker and a ${grp(V("asai2026", "datastore size") / 1e6)}-million-paper datastore.`, "Ablation ladder on Ollama comparing no reranking, a prompted reranker and a trained one, with paired intervals on at least 200 items."],
    ["H2", "Web search alone is a poor retrieval source for citation-bearing answers.", `Strand B: citation F1 ${f1(SRC["web only"].f1)} against ${f1(SRC._all_three.f1)} for combined sources.`, "Source ablation on the same questions with the same generator."],
    ["H3", "8-bit and 4-bit weights are equivalent to 16-bit on citation metrics within a margin fixed in advance.", "Strand C: mostly small benchmark losses with other quantization methods, larger for some. No citation metric.", "Equivalence test on citation existence and support for q8_0, q4_K_M and fp16 with the same pipeline."],
    ["H4", "Polling-based power readings cannot resolve short calls, so energy must be reported per query.", `Strand D: nvidia-smi samples about ${V("yang2024smi", "share of runtime")}% of runtime on A100 and H100.`, "Compare polled energy with an external power meter on the same runs."],
    ["H5", "A post-generation existence check removes unverifiable references at negligible cost.", `Pilot: ${nNotVerified} of ${S.n} references not verifiable as written.`, "Run a validated checker on the outputs of local pipelines and report its sensitivity and specificity on human-labelled controls."],
  ],
  [600, 2500, 3000, 2926]);

// ================================================================= LIMITATIONS
H1("Limitations");
P("**Search and extraction.** The search was targeted and not exhaustive, no screening log exists, and one extractor, itself an AI agent, took all values without a second check. Most values come from abstracts, which can differ from the full text, and most of the 2026 sources are preprints that have not completed peer review. The set of studies is therefore a sample of what exists, and it may be biased towards studies that are easy to find.");
P("**Comparability.** The studies measure different things, so the paper lists values and does not combine them. The ablation values come from a single reported run of one article, without variance, on one benchmark, with components that were trained for the task. Small differences cannot be interpreted.");
P(`**Pilot audit.** The audit covers one model, one prompt template, ten mainstream topics and ${S.n} references. The verification rules were partly written after data were seen and are listed with their amendments. The primary instrument failed for ${nS2err} of ${S.n} items and was replaced by others for those items. The generator and the agent that executed the audit are the same model. The audit checks existence and attribution, not whether a paper supports a claim, and its sample is too small to separate the two domains with confidence. The author did not independently repeat the checks.`);
P("**Scope of claims.** No Ollama, GPU or local-hardware experiment was run, and no model other than the one in the pilot was tested. The pilot makes no statement about open models served locally, nor about models of any other size or release date. Everything said about local pipelines is a hypothesis.");

// ================================================================= CONCLUSION
H1("Conclusion");
P(`Published audits agree that language models can give references that cannot be verified, but they disagree on how often, because they measure different things on different material. In a small pilot, one current model given mainstream topics gave no wholly invented reference among ${S.n}, and ${W(nNotVerified)} of ${S.n} (${pc(nNotVerified / S.n)}%) could not be verified as written. That figure comes with wide intervals and a verification procedure that was partly refined while the data were checked, so it should be read as a prompt for a proper study and not as a rate.`);
P("For a locally served retrieval pipeline that must cite real papers, the collected evidence points to two practical steps: keep a reranking step and avoid web search as the only source, and check every reference against an external index after generation. The evidence on quantization and energy is indirect, because it concerns other methods, other hardware and benchmark accuracy, not citation fidelity. The five hypotheses in Table 9 state what a prospective Ollama study should test, with the measurements and equivalence margins fixed before the data are collected.");

// ================================================================= DECLARATIONS
H1("Declarations");
P(`**Supplementary material.** The evidence table with the location of every value (${nValues} rows), the ${S.n} generated references, the full instrument log, the scored table and its summary, the pilot protocol with its eight amendments, the scripts that compute every figure and table, and the three figures accompany this article.`);
P("**Data availability.** All data are in the supplement. The sources are publicly available papers and preprints, except for the OpenScholar article, which was read as the PDF supplied by the author.");
P("**Use of AI.** The evidence extraction, the pilot audit, the computations, the figures and the first draft of the text were carried out by an AI agent (Claude Sonnet 5.5, Anthropic) at the author's direction. The agent is not an author and cannot take responsibility for the work. The author is responsible for the content.");
P("**What was not done.** No experiment was run on Ollama, on a GPU or on any local hardware. No number in this article was simulated or invented. Each is transcribed from a cited publication, computed by a formula stated in the text, or produced by the pilot audit, whose raw log is supplied.");
P("**Funding.** No specific funding was received for this work.");
P("**Competing interests.** The author declares no competing interests.");
P("**Author contributions.** M.S.S.S. conceived the study, directed the AI agent and is responsible for the manuscript.");
P("**Correspondence.** Mohammad Saeid Safaei Sadegh, Department of Computer Engineering, Qom Branch, Islamic Azad University, Qom, Iran. s.safaei@iau.ac.ir", { after: 240 });

// ================================================================= REFERENCES
H1("References");
order.forEach((k, i) => {
  body.push(new Paragraph({
    spacing: { after: 70, line: 252 },
    alignment: AlignmentType.LEFT,
    indent: { left: 480, hanging: 480 },
    children: runs(`[${i + 1}]\t${REFS[k]}`, { size: 20 }),
    tabStops: [{ type: "left", position: 480 }],
  }));
});
const uncited = Object.keys(REFS).filter((k) => !order.includes(k));
if (uncited.length) console.log("NOTE: reference keys never cited (not printed):", uncited.join(", "));
if (tcount !== 9 || fcount !== 3) throw new Error(`expected 9 tables and 3 figures, got ${tcount} and ${fcount}`);

// ================================================================= DOCUMENT
const doc = new Document({
  creator: "Mohammad Saeid Safaei Sadegh",
  title: TITLE,
  styles: {
    default: { document: { run: { font: FONT, size: 22 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 28, bold: true },
        paragraph: { spacing: { before: 320, after: 140 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 23, bold: true, italics: true },
        paragraph: { spacing: { before: 200, after: 90 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 18 })] })] }) },
    children: body,
  }],
});
Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync("synthesis.docx", buf);
  console.log("written synthesis.docx;", order.length, "references cited;", tcount, "tables;", fcount, "figures");
});
