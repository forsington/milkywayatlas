"""The Maps panel's Star type counts for Measured and Full, counted over every star of a tile build (smoke test
2026-12-27).

Run from pipeline/:  ATLAS_TILES=<data>/layers-1.4/all-farstars uv run map_counts.py

In Light the counts come with star-types.json, for stars.bin. With the tiles the viewer holds only the pages it
streamed, so it cannot count the types itself: they are counted here once from each tile's .t (its stars' type in the
low two bits, star_types.py's order) and shipped with the viewer as viewer/map-counts.json, eight numbers a build:

  {"build": "stars-<b>", "trees": {"v": {"stars": n, "types": {"main": n, "subgiant": n, "giant": n, "white": n},
                                         "bytes": {"type": n, "mh": n, "age": n, "all": n}},
                                   "e": {...}}}

Measured is tree v, Full is v and e. How many stars have a metallicity or an age, per tree, is in the value maps'
maps.json. Run again after a new tile build.

1.4 (smoke test 2026-12-27): "bytes" is how much each tree can download, for the sizes the Maps panel and the Stars
table show: per map, the files it fetches (Star type .t and its glow .gt, Metallicity .m and .gm, Age .a and .ga), and
all, every file of the tree the viewer serves, from the tiles and the side files' folders (ATLAS_TILE_MAPS,
ATLAS_TILE_GLOW, ATLAS_TILE_SHARES, by default as vite.config.ts has them). Side files come only for the pages streamed,
so these are the most a map or a tree can cost.
"""
import json
import os
import pathlib
import re
import sys

import numpy as np

from build_tiles import read_index

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "viewer" / "map-counts.json"
NAMES = ["main", "subgiant", "giant", "white"]   # as star_types.py and viewer/maps.ts
SERVED = re.compile(r"^(index\.bin|r[0-7]*\.(bin|t|c|m|a|p|gt|gm|ga|gq))$")   # a tree's files, as vite.config.ts's TILE_FILE
MAPS = {"type": (".t", ".gt"), "mh": (".m", ".gm"), "age": (".a", ".ga")}   # each map's files


def count_tree(tree_dir):
    head, tiles = read_index((tree_dir / "index.bin").read_bytes())
    types = np.zeros(4, np.int64)
    for t in tiles:
        if t["count"]:
            ty = np.fromfile(tree_dir / f"{t['path']}.t", np.uint8)
            if len(ty) != t["count"]:
                raise ValueError(f"{tree_dir.name}/{t['path']}.t: {len(ty)} stars, the tile has {t['count']}")
            types += np.bincount(ty & 3, minlength=4)
    if types.sum() != head["stars"]:
        raise ValueError(f"tree {tree_dir.name}: {types.sum():,} types counted, the tree has {head['stars']:,}")
    return {"stars": int(head["stars"]), "types": {n: int(v) for n, v in zip(NAMES, types)}}


def tree_bytes(dirs, tree):
    """The bytes tree can download: each file from the first of dirs (the tiles' build folder, then the side files')
    that has it, as the viewer's server looks for it."""
    size = {}
    for d in dirs:
        if (d / tree).is_dir():
            with os.scandir(d / tree) as it:
                for e in it:
                    if e.name not in size and SERVED.match(e.name) and e.is_file():
                        size[e.name] = e.stat().st_size
    ext = {}
    for name, n in size.items():
        x = name[name.rfind("."):]
        ext[x] = ext.get(x, 0) + n
    out = {k: sum(ext.get(x, 0) for x in xs) for k, xs in MAPS.items()}
    out["all"] = sum(size.values())
    return out


def main():
    root = pathlib.Path(os.environ.get("ATLAS_TILES") or ROOT / "data" / "tiles")
    build = json.loads((root / "tiles.json").read_text())["build"]
    src = root / build
    # the side files' folders, with vite.config.ts's defaults
    maps = pathlib.Path(os.environ.get("ATLAS_TILE_MAPS") or ROOT / "data" / "maps-1.4" / root.name)
    glow = pathlib.Path(os.environ.get("ATLAS_TILE_GLOW") or maps)
    shares = pathlib.Path(os.environ.get("ATLAS_TILE_SHARES") or glow)
    dirs = [src] + [f / build for f in (maps, glow, shares)]
    trees = {p.name: count_tree(p) for p in sorted(src.iterdir()) if (p / "index.bin").is_file()}
    if "v" not in trees:
        sys.exit("the build has no Measured tree (v)")
    for name, c in trees.items():
        c["bytes"] = tree_bytes(dirs, name)
        print(name, c["stars"], c["types"], {k: f"{n / 1e9:.2f} GB" for k, n in c["bytes"].items()})
    OUT.write_text(json.dumps({"build": build, "trees": trees}, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
