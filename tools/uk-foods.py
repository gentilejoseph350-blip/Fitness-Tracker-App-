"""Makes src/data/ukFoods.json from the UK government's food table (CoFID 2021).

Only needed if a newer table comes out. Download the .xlsx from
https://www.gov.uk/government/publications/composition-of-foods-integrated-dataset-cofid
then run:  python3 tools/uk-foods.py <the file>.xlsx     (needs: pip install openpyxl)

Contains public sector information licensed under the Open Government Licence v3.0.
Each food becomes [code, name, kcal, protein, carbs, fat] for 100 g, or for 100 ml when a 1
is added on the end (milk, juice, tea, beer and so on). null means the table doesn't know.
"""
import json, os, sys

import openpyxl

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../src/data/ukFoods.json")
MILK = ("BAE", "BAH", "BAK")            # weighed in the table, poured in real life: 100 ml of milk is 103 g
POURED = ("PAC", "PCA", "PCC", "Q", "FC", "PE")
POWDER = ("powder", "undiluted", "concentrate", "dried", "essence")


def number(x):
    text = str(x if x is not None else "N").strip().strip("()")
    if text.startswith("Tr"):
        return 0                         # a trace
    try:
        return float(text)
    except ValueError:
        return None                      # N: in the food, but nobody has measured how much


def main(path):
    sheet = openpyxl.load_workbook(path, read_only=True, data_only=True)["1.3 Proximates"]
    out = []
    for r in list(sheet.iter_rows(values_only=True))[3:]:
        code, name, group = str(r[0]), " ".join(str(r[1]).split()), str(r[3] or "")
        kcal, protein, carbs, fat = number(r[12]), number(r[9]), number(r[11]), number(r[10])
        # "Weighed with bone/skin" rows are per 100 g including the waste, which is easy to get wrong.
        if kcal is None or "weighed with" in name or "weighed whole" in name:
            continue
        ml = (group.startswith(POURED) or group in MILK) and not any(w in name.lower() for w in POWDER)
        times = 1.03 if group in MILK and ml else 1
        row = [code, name, round(kcal * times)] + [None if v is None else round(v * times, 1) for v in (protein, carbs, fat)]
        out.append(row + [1] if ml else row)
    out.sort(key=lambda x: x[1].lower())
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("[\n" + ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in out) + "\n]\n")
    print(len(out), "foods,", os.path.getsize(OUT) // 1024, "KB")


main(sys.argv[1])
