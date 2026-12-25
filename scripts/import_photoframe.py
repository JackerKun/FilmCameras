"""Copy active PhotoFrame sticker art and build the static exhibit catalog."""
import csv
import json
from pathlib import Path
import shutil
import subprocess
import sys
from urllib.parse import unquote

from PIL import Image

from apply_camera_specs import apply_camera_specs, write_catalog

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(sys.argv[1]).expanduser().resolve() if len(sys.argv) > 1 else ROOT.with_name("PhotoFrame")
CAMERA_FORMAT = {"instant": "即时", "135": "135", "645": "120", "66": "120", "67": "120", "68": "120", "69": "120", "612": "120", "617": "120"}
FRAME = {"645": "6×4.5", "66": "6×6", "67": "6×7", "68": "6×8", "69": "6×9", "612": "6×12", "617": "6×17"}
CAMERA_TYPE = {"rangefinder": "旁轴", "slr": "单反", "compact": "便携机", "medium": "单反", "tlr": "双反", "folding": "折叠机", "pano": "宽幅", "toy": "简易相机", "instant": "即时相机"}
HALF_FRAME = {"pentax-17", "kodak-ektar-h35", "kodak-ektar-h35n", "olympus-pen-f", "olympus-pen-ft", "olympus-pen-ee3", "canon-demi-ee17", "ricoh-auto-half-e", "konica-recorder"}
FEATURED = ["pentax-67ii", "olympus-pen-ee3", "mamiya-7ii", "fuji-tiara", "seagull-4a", "leica-minilux", "fuji-gs645s", "kodak-ektar-h35n"]
BRAND_ALIASES = {"Kodak": "柯达", "Fujifilm": "富士 Fuji Fujicolor", "Ilford": "伊尔福 伊尔福德", "Kentmere": "肯特米尔", "Foma": "福马", "Lomography": "洛莫 Lomo", "AgfaPhoto": "爱克发", "Rollei": "禄来", "CineStill": "电影卷", "Harman": "哈曼"}
BRAND_REFERENCES = {
    "Nikon": ["Nikon Camera Chronicle", "https://imaging.nikon.com/imaging/information/chronicle/"],
    "Canon": ["Canon Camera Museum", "https://global.canon/en/c-museum/"],
    "Hasselblad": ["哈苏 500 系历史", "https://www.hasselblad.com/about/history/500-series/"],
    "Kodak": ["Kodak 胶片技术资料", "https://www.kodakprofessional.com/en-gb/photographers/resources"],
    "Fujifilm": ["富士胶片产品资料", "https://www.fujifilm.com/us/en/consumer/film-quicksnap/film"],
    "Ilford": ["ILFORD 技术资料", "https://www.ilfordphoto.com/technical-downloads/"],
    "Kentmere": ["ILFORD / Kentmere 技术资料", "https://www.ilfordphoto.com/technical-downloads/"],
    "Harman": ["HARMAN 胶片资料", "https://harmanphoto.co.uk/"],
    "Lomography": ["Lomography 胶片目录", "https://shop.lomography.com/us/film"],
    "CineStill": ["CineStill 胶片目录", "https://cinestillfilm.com/collections/film"],
    "Foma": ["FOMA 黑白负片目录", "https://www.foma.cz/en/catalogue-bw-negative-films-detail-273"],
}
VETTED_CAMERA_REFERENCES = {
    "pentax-67ii": ["PENTAX 67II 官方规格", "https://www.ricoh-imaging.co.jp/english/products/filmcamera/medium/672/index.html"],
    "mamiya-7ii": ["Mamiya 7 II 原厂说明书", "https://ianbfoto.com/downloads/Mamiya%206%2B7/Mamiya_7II_Instructions.pdf"],
    "fuji-gs645": ["Fujica GS645 系列原厂手册", "https://ianbfoto.com/downloads/Fuji/Fuji%20GS645%20Brochure%2001089.pdf"],
    "fuji-gs645s": ["Fujica GS645 系列原厂手册", "https://ianbfoto.com/downloads/Fuji/Fuji%20GS645%20Brochure%2001089.pdf"],
    "fuji-ga645wi": ["Fujifilm GA645 原厂手册", "https://www.cameramanuals.org/prof_pdf/fujifilm_ga645_full.pdf"],
    "olympus-pen-ee3": ["Olympus PEN 系列原厂目录", "https://www.pacificrimcamera.com/rl/00390/00390.pdf#page=8"],
    "seagull-4a": ["海鸥 4A 原厂说明书", "https://www.cameramanuals.org/pdf_files/seagull-4a.pdf"],
    "kodak-ektar-h35n": ["H35N 产品与实拍评测", "https://amateurphotographer.com/review/kodak-ektar-h35n-review/"],
    "fuji-tiara": ["Cardia Tiara / DL Super Mini 资料", "https://www.pointandshootfilmcameras.com/content/fujifilm-dl-super-mini-cardia-tiara-as-a-compact-a-film-camera/"],
    "nikon-f6": ["尼康 F6 官方产品资料", "https://www.nikon.com.cn/sc_CN/product/film-slr-cameras/%E8%83%B6%E7%89%87%E5%8D%95%E9%95%9C%E5%8F%8D%E5%85%89%E7%9B%B8%E6%9C%BAf6"],
    "lomo-lca-120": ["Lomo LC-A 120 官方资料", "https://www.lomography.com/magazine/312028-lomopedia-lc-a-120"],
}

def read_tsv(path, width):
    values = {}
    with path.open(encoding="utf-8", newline="") as file:
        for row in csv.reader(file, delimiter="|", quoting=csv.QUOTE_NONE):
            if len(row) != width or row[0] in values:
                raise ValueError(f"Invalid or duplicate entry in {path.name}: {row}")
            values[row[0]] = [value.strip() for value in row[1:]]
    return values

def copy_art(asset):
    source = asset["src"]
    if source.startswith("data:image/svg+xml") and "," in source:
        archive = ROOT / "assets/archive/film-cards" / f"{asset['id']}.svg"
        archive.parent.mkdir(parents=True, exist_ok=True)
        archive.write_text(unquote(source.split(",", 1)[1]), encoding="utf-8")
    elif source.startswith(("assets/camera-cutouts/", "assets/film-cassettes/", "assets/film-rolls/")):
        archive = ROOT / "assets/archive" / source.removeprefix("assets/")
        original = SOURCE / source
        archive.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(original, archive)
    else:
        raise ValueError(source)

    gallery = ROOT / "assets/exhibits" / archive.relative_to(ROOT / "assets/archive")
    gallery.parent.mkdir(parents=True, exist_ok=True)
    if archive.suffix == ".svg":
        shutil.copyfile(archive, gallery)
        width, height = 220, 142
    else:
        with Image.open(archive) as file:
            raster = file.convert("RGBA")
        raster.thumbnail((520, 520), Image.Resampling.LANCZOS)
        width, height = raster.size
        raster.save(gallery, "WEBP", quality=78, method=4, alpha_quality=95)
    return {"path": "./" + gallery.relative_to(ROOT).as_posix(), "archive": "./" + archive.relative_to(ROOT).as_posix(), "width": width, "height": height}

def reference(entry, maker, asset=None):
    sources = []
    if entry in VETTED_CAMERA_REFERENCES:
        sources.append(VETTED_CAMERA_REFERENCES[entry])
    if asset and asset.get("attribution") and asset["attribution"].get("source"):
        ref = asset["attribution"]
        if not any(ref["source"] == pair[1] for pair in sources):
            sources.append(["实机外观参考 · " + ref["title"], ref["source"]])
    if not sources and maker in BRAND_REFERENCES:
        sources.append(BRAND_REFERENCES[maker])
    return sources

def camera_frame(key, code):
    if key in HALF_FRAME:
        return "18×24mm 半格"
    if key == "xpan":
        return "24×36 / 24×65mm"
    if key == "widleux":
        return "约 24×59mm"
    if key == "robot-ii":
        return "24×24mm"
    if key in {"seagull-203", "kmz-moskva-5", "ensign-selfix-820-special"}:
        return FRAME[code] + (" / 6×4.5" if code == "66" else " / 6×6")
    if code == "instant":
        return "SX-70" if key == "polaroid-sx70" else "Instax Wide"
    if key == "linhof-technika70":
        return "按后背"
    return FRAME.get(code, "24×36mm")

def main():
    script = """
global.self = global.window = {};
require('./js/camera-sticker-fronts.js');
require('./js/sticker-library.js');
process.stdout.write(JSON.stringify(window.StickerLibrary.builtIns.filter(
    item => item.category.startsWith('camera-') || item.category.startsWith('film-')
)));
"""
    assets = json.loads(subprocess.check_output(["node", "-e", script], cwd=SOURCE))
    camera_notes = read_tsv(ROOT / "data/cameras.tsv", 5)
    film_notes = read_tsv(ROOT / "data/films.tsv", 8)
    cameras = []
    films = {}
    for asset in assets:
        key = asset["id"]
        image = copy_art(asset)
        if asset["category"].startswith("camera-"):
            name = key.removeprefix("camera-")
            maker, lens, introduction, practice = camera_notes.pop(name)
            type_code, code = asset["filters"]
            cameras.append({
                "id": key, "kind": "camera", "name": asset["name"], "brand": maker,
                "formats": [CAMERA_FORMAT[code]], "type": CAMERA_TYPE[type_code],
                "frame": camera_frame(name, code), "lens": lens, "intro": introduction, "notes": practice,
                "keywords": asset["tags"], "image": image, "sources": reference(name, maker, asset),
            })
            continue
        format = "135" if asset["category"] == "film-135" else "120"
        code = key.removeprefix("135-cassette-").removeprefix("120-roll-").removeprefix("120-")
        if code.startswith("fomapan"):
            code = "foma" + code.removeprefix("fomapan")
        maker, title, iso, type_label, process, intro, notes = film_notes[code]
        if code not in films:
            film_sources = reference(code, maker)
            if code.startswith("vision") or code == "doublex250":
                film_sources = [["Kodak 电影胶片资料", "https://www.kodak.com/en/motion/products/camera-films/"]]
            films[code] = {
                "id": "film-" + code, "kind": "film", "name": title, "brand": maker,
                "formats": [], "type": type_label, "iso": iso, "process": process,
                "intro": intro, "notes": notes, "sources": film_sources, "art": {},
                "keywords": " ".join((BRAND_ALIASES.get(maker, ""), asset["tags"])),
            }
        item = films[code]
        if format not in item["formats"]:
            item["formats"].append(format)
        version = "135 暗盒" if format == "135" else "120 卷轴" if key.startswith("120-roll-") else "120 标签卡"
        item["art"][version] = image
    if camera_notes or set(film_notes) != set(films):
        raise ValueError(f"Unused data rows: {list(camera_notes)}, {list(set(film_notes) - set(films))}")
    featured_rank = {name: rank for rank, name in enumerate(FEATURED)}
    cameras.sort(key=lambda item: (featured_rank.get(item["id"].removeprefix("camera-"), 99), item["brand"], item["name"].casefold()))
    camera_index = {item["id"]: item for item in cameras}
    for film in films.values():
        film["image"] = next(film["art"][label] for label in ("135 暗盒", "120 卷轴", "120 标签卡") if label in film["art"])
    featured_film = ["portra400", "hp5", "gold200", "ektar100", "velvia50", "vision500t"]
    film_order = {name: rank for rank, name in enumerate(featured_film)}
    sorted_films = sorted(films.values(), key=lambda item: (film_order.get(item["id"].removeprefix("film-"), 99), item["brand"], item["name"]))
    payload = {
        "cameras": cameras, "films": sorted_films,
        "featured": [camera_index["camera-pentax-67ii"]["id"], "film-portra400"],
    }
    missing = [img["path"] for entry in cameras + sorted_films for img in ([entry["image"]] + list(entry.get("art", {}).values())) if not (ROOT / img["path"]).is_file()]
    if missing:
        raise ValueError(missing)
    write_catalog(apply_camera_specs(payload))
    print(f"{len(cameras)} cameras, {len(films)} film stocks, {len(assets)} artworks")

if __name__ == "__main__":
    main()
