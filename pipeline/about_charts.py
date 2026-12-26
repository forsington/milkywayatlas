"""The About panel's charts for Measured and Full, counted over every star of a tile build (smoke test 2026-12-26).

Run from pipeline/:  ATLAS_TILES=<data>/layers-1.4/all-farstars uv run about_charts.py

In Light the viewer counts the charts from stars.bin as it loads (main.ts, took). With the tiles it holds only the
pages it streamed, a few nested cubes round the camera, so its counts drew those cubes and not the galaxy. These are
the same counts over all of each tree, done once here and shipped with the viewer (a few hundred kB, fetched only
when the About panel opens in Measured or Full):

  viewer/about/map-measured.png   the view from galactic north, as main.ts draws it: MAP_N cells a side over MAP_R pc
  viewer/about/map-full.png       each way from the Sun, log density scaled to the 99.5th percentile, white on black
  viewer/about/charts.json        the build counted; per position its stars by distance (DIST_N bins of log10 ly,
                                  DIST_STEP wide) and by certainty byte (the distance error from parallax, which the
                                  Stars slider filters on in both trees)

Measured is tree v, Full is v and e. Run again after a new tile build.
"""
import json
import os
import pathlib
import struct
import sys
import time
import zlib

import numpy as np

from build_tiles import STAR, read_index

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "viewer" / "about"
MAP_N, MAP_R = 384, 4000.0                  # as main.ts
DIST_LO, DIST_STEP, DIST_N = 0.0, 0.1, 47
PC_IN_LY = 3.2615637771674333
CHUNK = 1 << 24                             # stars read at once


def count_tree(tree_dir, tiles):
    grid = np.zeros(MAP_N * MAP_N, np.int64)
    dist = np.zeros(DIST_N, np.int64)
    qh = np.zeros(256, np.int64)
    done, total, t0 = 0, sum(t["count"] for t in tiles), time.time()
    for t in tiles:
        path = tree_dir / f"{t['path']}.bin"
        for start in range(0, t["count"], CHUNK):
            n = min(CHUNK, t["count"] - start)
            s = np.fromfile(path, STAR, count=n, offset=t["map_bytes"] + start * STAR.itemsize)
            assert len(s) == n, f"{path} is short"
            x, y, z = s["x"].astype(np.float64), s["y"].astype(np.float64), s["z"].astype(np.float64)
            mx = np.floor((x / MAP_R + 1) * 0.5 * MAP_N).astype(np.int64)
            my = np.floor((1 - y / MAP_R) * 0.5 * MAP_N).astype(np.int64)
            ok = (mx >= 0) & (mx < MAP_N) & (my >= 0) & (my < MAP_N)
            grid += np.bincount(my[ok] * MAP_N + mx[ok], minlength=MAP_N * MAP_N)
            with np.errstate(divide="ignore"):
                db = np.floor((np.log10(np.sqrt(x * x + y * y + z * z) * PC_IN_LY) - DIST_LO) / DIST_STEP)
            db = db[np.isfinite(db) & (db >= 0) & (db < DIST_N)].astype(np.int64)
            dist += np.bincount(db, minlength=DIST_N)
            qh += np.bincount((s["p"] >> 24).astype(np.int64), minlength=256)
        done += t["count"]
        if time.time() - t0 > 30:
            print(f"  {tree_dir.name}: {done:,} of {total:,}", flush=True)
            t0 = time.time()
    return grid, dist, qh


def tone(grid):
    """Log density, white on black, as main.ts draws Light's map: from the 0.5th to the 99.5th percentile of the cells
    with stars, to the 2.2. main.ts starts at one star; Full has hundreds in every cell, which drew it all grey."""
    nz = grid[grid > 0]
    lo, hi = np.log(np.percentile(nz, [0.5, 99.5]))
    t = np.clip((np.log(np.maximum(grid, 1)) - lo) / max(hi - lo, 1e-9), 0, 1) ** 2.2
    return np.where(grid > 0, np.round(255 * t), 0).astype(np.uint8).reshape(MAP_N, MAP_N)


def png(gray):
    """An 8-bit grey PNG, rows filtered by Paeth's predictor, so a smooth picture packs small."""
    h, w = gray.shape
    a = gray.astype(np.int16)
    left = np.pad(a, ((0, 0), (1, 0)))[:, :-1]
    up = np.pad(a, ((1, 0), (0, 0)))[:-1, :]
    ul = np.pad(a, ((1, 0), (1, 0)))[:-1, :-1]
    p = left + up - ul
    pa, pb, pc = np.abs(p - left), np.abs(p - up), np.abs(p - ul)
    pred = np.where((pa <= pb) & (pa <= pc), left, np.where(pb <= pc, up, ul))
    rows = ((a - pred) & 0xFF).astype(np.uint8)
    raw = b"".join(b"\x04" + rows[i].tobytes() for i in range(h))

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def main():
    root = pathlib.Path(os.environ.get("ATLAS_TILES") or ROOT / "data" / "tiles")
    tj = json.loads((root / "tiles.json").read_text())
    src = root / tj["build"]
    # ATLAS_ABOUT_COUNTS=<file.npz>: the counts are kept there, and read back while it names this build, so the
    # pictures can be drawn again without reading the stars
    keep = os.environ.get("ATLAS_ABOUT_COUNTS")
    counts = {}
    if keep and pathlib.Path(keep).exists():
        z = np.load(keep)
        if str(z["build"]) == tj["build"]:
            counts = {name: (z[f"{name}_grid"], z[f"{name}_dist"], z[f"{name}_q"]) for name in tj["trees"]}
    for name in tj["trees"]:
        if name in counts:
            continue
        _, tiles = read_index((src / name / "index.bin").read_bytes())
        print(f"tree {name}: {len(tiles):,} tiles, {sum(t['count'] for t in tiles):,} stars", flush=True)
        counts[name] = count_tree(src / name, tiles)
    if keep:
        np.savez(keep, build=tj["build"], **{f"{n}_{k}": a for n, c in counts.items() for k, a in zip(("grid", "dist", "q"), c)})
    if "v" not in counts:
        sys.exit("the build has no Measured tree (v)")
    OUT.mkdir(parents=True, exist_ok=True)
    out = {"build": tj["build"], "map_n": MAP_N, "map_r": MAP_R}
    for mode, trees in (("measured", ["v"]), ("full", [t for t in ("v", "e") if t in counts])):
        grid = sum(counts[t][0] for t in trees)
        (OUT / f"map-{mode}.png").write_bytes(png(tone(grid)))
        out[mode] = {"stars": int(sum(counts[t][2].sum() for t in trees)),
                     "dist": [int(v) for v in sum(counts[t][1] for t in trees)],
                     "q": [int(v) for v in sum(counts[t][2] for t in trees)]}
    (OUT / "charts.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
    for f in sorted(OUT.iterdir()):
        print(f"{f.relative_to(ROOT)}: {f.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
