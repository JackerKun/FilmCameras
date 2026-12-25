"""Merge the editable camera data into the static catalog without copying artwork."""
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIELDS = ("year", "edition", "focus", "exposure", "metering", "shutter", "flash", "iso", "advance", "power", "dimensions", "weight")

def table(path):
    with path.open(encoding="utf-8", newline="") as file:
        rows = list(csv.DictReader(file, delimiter="|"))
    result = {}
    for row in rows:
        if None in row or any(value is None for value in row.values()) or row["id"] in result:
            raise ValueError(f"Invalid or duplicate row in {path.name}: {row}")
        result[row["id"]] = {key: value.strip() for key, value in row.items() if key != "id"}
    return result

def apply_camera_specs(catalog):
    models = table(ROOT / "data/camera-specs.tsv")
    sources = table(ROOT / "data/camera-references.tsv")
    camera_ids = {entry["id"].removeprefix("camera-") for entry in catalog["cameras"]}
    if camera_ids != set(models):
        raise ValueError(f"Missing specifications: {camera_ids - set(models)}. Unknown cameras: {set(models) - camera_ids}.")
    for entry in catalog["cameras"]:
        row = models[entry["id"].removeprefix("camera-")]
        if not all(row[key] for key in ("focus", "exposure", "metering", "shutter", "advance", "power", "features")):
            raise ValueError(f"Incomplete core specifications: {entry['id']}")
        entry["specs"] = {key: row[key] for key in FIELDS if row[key]}
        entry["functions"] = row["features"].split("^")
        ref = sources[row["reference"]]
        if not ref["url"].startswith("https://"):
            raise ValueError(ref)
        entry["sources"] = [[ref["title"], ref["url"]], *[
            item for item in entry["sources"] if item[1] != ref["url"]
        ]]
    return catalog

def write_catalog(catalog):
    output = json.dumps(catalog, ensure_ascii=False, indent=2)
    (ROOT / "data/catalog.json").write_text(output + "\n", encoding="utf-8")
    (ROOT / "data/catalog.js").write_text("window.FilmCameraCatalog = " + output + ";\n", encoding="utf-8")

if __name__ == "__main__":
    data = json.loads((ROOT / "data/catalog.json").read_text(encoding="utf-8"))
    write_catalog(apply_camera_specs(data))
    print(f"Updated {len(data['cameras'])} camera records")
