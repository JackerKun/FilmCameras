"""Build a self-contained Xiaohongshu H5 tool from the static museum."""
import argparse
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SIZE_LIMIT = 10 * 1024 ** 2
FILE_LIMIT = 200
EXTENSIONS = {".html", ".css", ".js", ".svg", ".webp"}
ATLAS_COLUMNS = 3
ATLAS_ROWS = 2
TILE_GAP = 2
HTML_DEPENDENCY = re.compile(r'(?:src|href)="([^"#][^"]*)"')

def load_art(path):
    with Image.open(path) as opened:
        raster = opened.convert("RGBA")
    raster.thumbnail((418, 418), Image.Resampling.LANCZOS)
    return raster


def save_webp(raster, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    raster.save(target, "WEBP", quality=74, method=4, alpha_quality=92)


def pack_artwork(staging, artwork, standalone):
    atlas_assets = []
    for path, entries in artwork.items():
        source = ROOT / path
        if source.suffix == ".svg":
            target = staging / path
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
        elif path in standalone:
            raster = load_art(source)
            save_webp(raster, staging / path)
            for entry in entries:
                entry.update(width=raster.width, height=raster.height)
        else:
            atlas_assets.append(path)

    capacity = ATLAS_COLUMNS * ATLAS_ROWS
    for start in range(0, len(atlas_assets), capacity):
        paths = atlas_assets[start:start + capacity]
        rasters = [load_art(ROOT / path) for path in paths]
        column_widths = [max(raster.width for raster in rasters[column::ATLAS_COLUMNS])
                         for column in range(min(ATLAS_COLUMNS, len(rasters)))]
        row_heights = [max(raster.height for raster in rasters[row:row + ATLAS_COLUMNS])
                       for row in range(0, len(rasters), ATLAS_COLUMNS)]
        sheet = Image.new("RGBA", (
            sum(column_widths) + TILE_GAP * (len(column_widths) - 1),
            sum(row_heights) + TILE_GAP * (len(row_heights) - 1),
        ))
        atlas_path = f"./assets/atlases/plate-{start // capacity + 1:03d}.webp"
        for index, (path, raster) in enumerate(zip(paths, rasters)):
            row, column = divmod(index, ATLAS_COLUMNS)
            x = sum(column_widths[:column]) + column * TILE_GAP
            y = sum(row_heights[:row]) + row * TILE_GAP
            sheet.paste(raster, (x, y))
            for entry in artwork[path]:
                entry.update(path=atlas_path, x=x, y=y, width=raster.width, height=raster.height,
                             atlasWidth=sheet.width, atlasHeight=sheet.height)
        save_webp(sheet, staging / atlas_path)


def stage(staging):
    for relative in ("css/museum.css", "js/museum.js", "js/minitool-artwork.js"):
        destination = staging / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / relative, destination)

    html = (ROOT / "index.html").read_text(encoding="utf-8")
    html = html.replace("<body>", '<body data-container="minitool">', 1)
    entry_script = '<script defer src="./js/museum.js"></script>'
    assert html.count(entry_script) == 1
    html = html.replace(entry_script, '<script defer src="./js/minitool-artwork.js"></script>\n  ' + entry_script)
    assert 'data-container="minitool"' in html
    (staging / "index.html").write_text(html, encoding="utf-8")

    data = json.loads((ROOT / "data/catalog.json").read_text(encoding="utf-8"))
    artwork = {}
    for entry in data["cameras"] + data["films"]:
        entry["sources"] = [[title] for title, _ in entry["sources"]]
        images = [entry["image"], *entry.get("art", {}).values()]
        for image in images:
            image.pop("archive", None)
            url = image["path"]
            if not url.startswith("./assets/exhibits/") or ".." in Path(url).parts:
                raise ValueError(url)
            artwork.setdefault(url, []).append(image)

    dependencies = HTML_DEPENDENCY.findall(html)
    pack_artwork(staging, artwork, set(dependencies))
    (staging / "data").mkdir()
    (staging / "data/catalog.js").write_text(
        "window.FilmCameraCatalog = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )

    if any(not url.startswith("./") or not (staging / url).is_file() for url in dependencies):
        raise ValueError(f"External or missing entry resource: {dependencies}")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audit", required=True, type=Path, help="Path to the minitool Python audit script")
    args = parser.parse_args()
    out = ROOT / "dist"
    out.mkdir(exist_ok=True)
    package = out / "Film-Camera-Xiaohongshu.zip"

    with tempfile.TemporaryDirectory(prefix="film-camera-minitool-", dir=out) as temporary:
        work = Path(temporary)
        layout = work / "site"
        layout.mkdir()
        stage(layout)
        subprocess.run(["python3", str(args.audit.resolve()), str(layout)], check=True)
        archive = work / package.name
        files = sorted(file for file in layout.rglob("*") if file.is_file())
        if len(files) > FILE_LIMIT:
            raise ValueError(f"Xiaohongshu ZIP contains {len(files)} files, limit is {FILE_LIMIT}")
        with ZipFile(archive, "w", ZIP_DEFLATED, compresslevel=8) as bundle:
            for file in files:
                if file.suffix not in EXTENSIONS:
                    raise ValueError(file)
                bundle.write(file, file.relative_to(layout).as_posix())

        if archive.stat().st_size > SIZE_LIMIT:
            raise ValueError("Xiaohongshu ZIP exceeds 10 MiB")
        with ZipFile(archive) as bundle:
            assert bundle.testzip() is None
            assert [name for name in bundle.namelist() if name.endswith(".html")] == ["index.html"]
        subprocess.run(["python3", str(args.audit.resolve()), str(archive)], check=True)
        archive.replace(package)
    print(f"{package} ({len(files)} files, {package.stat().st_size / (1024 ** 2):.2f} MiB)")

if __name__ == "__main__":
    main()
