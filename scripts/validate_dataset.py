import csv
import json
from collections import Counter
from pathlib import Path

RAW_DIR = Path("data/raw/extracted/twiggy_genie_v1")

def main():
    with open(RAW_DIR / "restaurants.json", encoding="utf-8") as f:
        r_json = json.load(f)
    with open(RAW_DIR / "dishes.json", encoding="utf-8") as f:
        d_json = json.load(f)
    with open(RAW_DIR / "intents.json", encoding="utf-8") as f:
        intents = json.load(f)
    with open(RAW_DIR / "restaurants.csv", newline="", encoding="utf-8") as f:
        r_csv = list(csv.DictReader(f))
    with open(RAW_DIR / "dishes.csv", newline="", encoding="utf-8") as f:
        d_csv = list(csv.DictReader(f))

    r_diffs = []
    for j, c in zip(r_json, r_csv):
        if (
            j["id"] != c["id"]
            or j["name"] != c["name"]
            or j["city"] != c["city"]
            or j["cuisine"] != c["cuisine"]
            or j["description"] != c["description"]
            or str(j["is_open"]) != c["is_open"]
            or float(j["rating"]) != float(c["rating"])
            or int(j["price_band"]) != int(c["price_band"])
        ):
            r_diffs.append(j["id"])

    d_diffs = []
    for j, c in zip(d_json, d_csv):
        c_all = c["allergens"].split(";") if c["allergens"] else []
        if (
            j["id"] != c["id"]
            or j["restaurant_id"] != c["restaurant_id"]
            or j["name"] != c["name"]
            or j["veg_type"] != c["veg_type"]
            or str(j["jain_friendly"]) != c["jain_friendly"]
            or int(j["spice_level"]) != int(c["spice_level"])
            or j["allergens"] != c_all
            or int(j["price"]) != int(c["price"])
            or int(j["prep_minutes"]) != int(c["prep_minutes"])
            or float(j["rating"]) != float(c["rating"])
        ):
            d_diffs.append(j["id"])

    egg_missing_allergen = [d["id"] for d in d_json if d["veg_type"] == "egg" and "egg" not in d["allergens"]]
    nonveg_jain = [d["id"] for d in d_json if d["veg_type"] != "veg" and d["jain_friendly"]]
    name_anomalies = []
    for d in d_json:
        low = d["name"].lower()
        if ("prawn" in low or "fish" in low or "shrimp" in low) and "shellfish" not in d["allergens"]:
            name_anomalies.append((d["id"], d["name"], d["allergens"], "missing shellfish?"))
        if "egg" in low and "egg" not in d["allergens"]:
            name_anomalies.append((d["id"], d["name"], d["allergens"], "missing egg?"))
        if "peanut" in low and "peanut" not in d["allergens"]:
            name_anomalies.append((d["id"], d["name"], d["allergens"], "missing peanut?"))
        if "paneer" in low and "dairy" not in d["allergens"]:
            name_anomalies.append((d["id"], d["name"], d["allergens"], "missing dairy?"))

    report = {
        "restaurants_json_count": len(r_json),
        "restaurants_csv_count": len(r_csv),
        "dishes_json_count": len(d_json),
        "dishes_csv_count": len(d_csv),
        "intents_count": len(intents),
        "restaurant_json_csv_diffs": len(r_diffs),
        "dish_json_csv_diffs": len(d_diffs),
        "unique_restaurant_ids": len({r["id"] for r in r_json}),
        "unique_dish_ids": len({d["id"] for d in d_json}),
        "egg_veg_type_missing_egg_allergen_count": len(egg_missing_allergen),
        "nonveg_marked_jain_count": len(nonveg_jain),
        "name_vs_allergen_anomalies_count": len(name_anomalies),
        "name_vs_allergen_anomalies_sample": name_anomalies[:10],
        "spice_levels": dict(Counter(d["spice_level"] for d in d_json)),
        "allergens": dict(Counter(a for d in d_json for a in d["allergens"])),
        "cities": dict(Counter(r["city"] for r in r_json)),
        "open_hours_values": dict(Counter(r["open_hours"] for r in r_json)),
    }
    print(json.dumps(report, indent=2))

if __name__ == "__main__":
    main()
