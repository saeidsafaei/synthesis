"""Convert the CSV/TSV files to the JSON files that paper/build_synth.js reads. Run from the synth/ folder."""
import csv, json, os
here = os.path.dirname(os.path.abspath(__file__))
pilot = os.path.join(here, "..", "pilot")
def rd(path, delim=","):
    with open(path, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f, delimiter=delim))
json.dump(rd(os.path.join(here, "evidence.csv")), open(os.path.join(here, "evidence.json"), "w", encoding="utf-8"), indent=0)
json.dump(rd(os.path.join(pilot, "final_scored.csv")), open(os.path.join(pilot, "final_scored.json"), "w", encoding="utf-8"), indent=0)
json.dump(rd(os.path.join(pilot, "log.tsv"), "\t"), open(os.path.join(pilot, "log.json"), "w", encoding="utf-8"), indent=0)
json.dump(rd(os.path.join(pilot, "generated.csv")), open(os.path.join(pilot, "generated.json"), "w", encoding="utf-8"), indent=0)
print("json files written")
