"""The Maps panel's Star type counts for Measured and Full, counted over every star of a tile build (smoke test
2026-12-27).

Run from pipeline/:  ATLAS_TILES=<data>/layers-1.4/all-farstars uv run map_counts.py

In Light the counts come with star-types.json, for stars.bin. With the tiles the viewer holds only the pages it
streamed, so it cannot count the types itself: they are counted here once from each tile's .t (its stars' type in the
low two bits, star_types.py's order) and shipped with the viewer as viewer/map-counts.json, eight numbers a build:

  {"build": "stars-<b>", "trees": {"v": {"stars": n, "types": {"main": n, "subgiant": n, "giant": n, "white": n}},
                                   "e": {...}}}

Measured is tree v, Full is v and e. How many stars have a metallicity or an age, per tree, is in the value maps'
maps.json. Run again after a new tile build.
"""
import json
import os
import pathlib
import sys

import numpy as np

from build_tiles import read_index

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "viewer" / "map-counts.json"
NAMES = ["main", "subgiant", "giant", "white"]   # as star_types.py and viewer/maps.ts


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


def main():
    root = pathlib.Path(os.environ.get("ATLAS_TILES") or ROOT / "data" / "tiles")
    build = json.loads((root / "tiles.json").read_text())["build"]
    src = root / build
    trees = {p.name: count_tree(p) for p in sorted(src.iterdir()) if (p / "index.bin").is_file()}
    if "v" not in trees:
        sys.exit("the build has no Measured tree (v)")
    for name, c in trees.items():
        print(name, c["stars"], c["types"])
    OUT.write_text(json.dumps({"build": build, "trees": trees}, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
