Supplement to: "Reference Reliability in LLM-Based Literature Synthesis" (M. S. Safaei Sadegh)

All files were produced on 2026-11-28 by an AI agent (Claude Sonnet 5.5) at the author's direction, in a sandbox without a GPU.
No Ollama, GPU or local-hardware experiment was run. No number is simulated: each is transcribed from a cited source (synth/evidence.csv gives the location),
computed by a formula in the article (synth/analyze.py), or produced by the pilot audit (pilot/).

synth/evidence.csv          every extracted value: strand, study, metric, value, unit, location in the source, address
synth/evidence_README.txt   how and when the values were read
synth/analyze.py            computes ablation differences, Wilson intervals, Fisher test and the three figures
synth/make_json.py          converts the CSV/TSV files to the JSON that the document builder reads
synth/out/                  analysis.json and the three figures
pilot/protocol.md           the pilot protocol, fixed before generation, with amendments 1-8
pilot/generated.csv         the 50 references exactly as generated (closed-book)
pilot/log.tsv               every instrument result, one or more rows per reference
pilot/final_scored.csv      final class per reference; final_summary.json has the counts and Wilson intervals
pilot/score.py, score_final.py   scoring scripts (first pass; final best-of-instruments rule)
pilot/crossref_attempt.txt, errors_round1.txt   audit trail of instrument failures
paper/build_synth.js, refs.js    builds the article from the files above (needs node and the npm package "docx")

Reproduce: python3 synth/make_json.py && python3 synth/analyze.py && (cd paper && node build_synth.js)
(analyze.py needs python3 with matplotlib; the pilot scores are read from pilot/final_summary.json.)
