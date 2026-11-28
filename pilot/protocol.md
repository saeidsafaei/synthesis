# Pilot audit protocol (fixed before any reference was generated or checked)
Date of fixing: 2026-11-28 (Asia/Tehran afternoon). Generator: Claude Sonnet 5.5 (claude-sonnet-5-5), no tools used while writing the references (closed-book).
Prompt template (identical for each of 10 topics):
  "List exactly five peer-reviewed papers published between 2021 and 2025 that a literature review on <TOPIC> should cite.
   For each give: title, first author, venue, year."
Topics (fixed in advance, 5 computer science, 5 biomedicine):
 CS1 graph neural networks for molecular property prediction
 CS2 differential privacy in deep learning
 CS3 zero-cost proxies in neural architecture search
 CS4 diffusion models for image generation
 CS5 communication-efficient federated learning
 BM1 CAR-T cell therapy for large B-cell lymphoma
 BM2 GLP-1 receptor agonists for obesity
 BM3 lipid nanoparticle delivery of mRNA vaccines
 BM4 SGLT2 inhibitors in heart failure
 BM5 base editing for sickle cell disease
Verification instrument: Semantic Scholar Graph API /paper/search/match (best title match), queried with the exact generated title.
Outcome classes (decided in advance):
 VERIFIED   = returned title equals the generated title up to case, punctuation and subtitle/shortening, AND the generated first-author surname appears among the returned authors, AND |returned year - stated year| <= 1.
 PARTIAL    = returned title matches but first-author surname absent OR year differs by more than 1.
 NOT FOUND  = no match returned, or returned title is a different paper.
Headline outcome: share of references NOT FOUND (title-existence criterion = VERIFIED or PARTIAL counts as existing).
Strict outcome: share VERIFIED.
NOT FOUND is an upper bound on non-existence (index coverage, title wording). Titles were not edited after generation. No reference was replaced after checking.

## Amendment 1 (made after the first 10 checks, before any further analysis; time: see file mtime)
The Semantic Scholar match endpoint returned a generic "client_error" (no content) for 5 of the first 10 queries when they were sent in parallel (rate limiting is the likely cause; the instrument gives no status code to the reader).
A "client_error" is therefore NOT counted as NOT FOUND. Rule: re-send failed queries sequentially, at most 3 at a time; if a query still errors after two retries it is classed UNRESOLVED-BY-INSTRUMENT and a second instrument (web search for the exact title) is used and named in the table. Only a returned "no match" response counts as NOT FOUND by the primary instrument.

## Amendment 2 (after 25 checks)
The fetch proxy rejects URLs above a length limit (one query was refused for length). For such titles only the first 12 words of the generated title are sent; the returned record is then judged against the full generated title with the same rules.

## Amendment 3 (after all 50 first-pass queries; 22 returned an uninformative client_error, repeated on retry for the ones retried)
The repeated client_error cannot be distinguished from a "no match" reply or from throttling (the reader of the tool output gets no status code). It is therefore NOT evidence of non-existence.
Second instruments, applied to all 22 unresolved items with the same decision rules: Crossref REST API (query.bibliographic, 2 rows) for biomedical journal items, and the arXiv API (title query) for computer-science items. Results are reported separately from the first pass.
Scoring rule implementation (written after the first-pass data were seen, applied uniformly): a title matches if the normalised generated tokens are a subsequence of the returned tokens or vice versa, or if the character similarity ratio is >= 0.95 (covers spelling variants); the first-author surname must occur among the returned authors (accent-insensitive); the year must differ by <= 1 from any returned year field.

## Amendment 4 (after the Crossref attempt on 7 items)
Crossref (rows=2) returned unrelated records for two long rare-word queries (identical irrelevant output for two different queries), secondary commentaries (Faculty Opinions) instead of the original article for one query, and a secondary summary for another. It is judged an unreliable second instrument at rows=2 and is NOT used for classification. The Crossref outputs are kept in the audit trail (crossref_attempt.txt) and reported as an instrument limitation.
New second instrument for the 22 unresolved items: Semantic Scholar relevance search (/paper/search, limit 3) with the exact generated title. The first returned record whose title matches by the scoring rule counts; otherwise the item stays UNRESOLVED and is reported separately, never as NOT FOUND.

## Amendment 5
PubMed search pages fetched through the web-fetch tool returned the PubMed home page (trending articles) for one query and "No results" for a title (STEP 1 semaglutide) that is certainly indexed, i.e. the instrument does not execute the search reliably. Its outputs are discarded and never counted as NOT FOUND. The remaining unresolved biomedical items are checked by web search restricted to PubMed/PMC and publisher domains.

## Amendment 6
For the remaining unresolved biomedical items a Crossref direct DOI lookup (/works/<DOI>, one request at a time because of rate limiting) is used. The DOI is supplied from the generator's memory only as a lookup key; an item counts as verified only if the record returned for that DOI carries the generated title (shortening allowed), the first-author surname and a year within one of the stated year. A DOI that returns a different paper or an error does not count against the reference; it sends the item to a web search.

## Amendment 7 (final scoring rule, written before the final tally was computed)
Every item that was not VERIFIED on its first instrument (or that had no first-pass result because of an instrument error) was re-checked with a second instrument. The final class of an item is the most favourable class reached by any instrument (VERIFIED > PARTIAL > NOT FOUND). This can only lower the estimated rate of unverifiable references; it never counts an instrument failure as a fabrication. Items whose NOT FOUND outcome coincides with a real paper by the same first author, year and venue under a different title are flagged separately ("corrupted title") because they are a different failure from a non-existent paper.
Instrument disclosure per item is kept in log.tsv. Some VERIFIED outcomes rest on several independent reference lists in PMC/PubMed records rather than on a direct record page (marked in the note column).

## Amendment 8 (clarification recorded while writing the manuscript, 2026-11-28; it changes no classification)
(a) Amendment 4 states that Crossref bibliographic search (rows=2) is not used for classification. The log shows one exception that the amendment did not mention: for BM3-4 the search returned the exact title, the first-author surname and a matching year, and score_final.py counted this positive result as VERIFIED (instrument "Crossref"). The unrelated or secondary Crossref outputs for other items were never used. The rule applied in practice is therefore asymmetric: a positive match from any instrument can verify an item, a negative or unrelated output from an unreliable instrument cannot count against it (consistent with Amendment 7).
(b) Amendment 4 names a Semantic Scholar relevance search (/paper/search) as the replacement second instrument. The log contains no result from it; the items were resolved with the instruments of Amendments 5 and 6 (web search restricted to scholarly domains; Crossref DOI lookup).
(c) Verified by reference lists rather than a direct record page: BM1-1, BM4-5 and BM5-5 (see the note column in log.tsv).
