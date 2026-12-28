"""The maps' glow: what the stars in each cell of a tile's light map are, so the viewer can colour the light of the stars
it does not draw by Star type, Metallicity and Age (1.4 smoke test, 2026-12-26).

    uv run map_cells.py <tiles build> <value maps build> <out build>
    e.g. uv run map_cells.py ../data/layers-1.4/all-farstars/stars-<b> ../data/maps-1.4/all-farstars/stars-<b> \\
                             ../data/maps-1.4/glow-farstars/stars-<b>

Reads, for each tree (v, e), index.bin and each tile's .bin (its map's cell numbers and its stars' places) and .t
(star types) from the tiles, and its .m and .a (metallicity, age; value_maps.py) from the value maps. Writes into
<out build>/<tree>/ only, three files a tile beside the others when served, each a record a cell of the tile's map, in
the map's order, so a map asks only for its own:

  <path>.gt  u8 x4   the share of the cell's stars of each type (main sequence, subgiants, giants, white dwarfs), of 255
                     (all four 0: the cell holds no star, never in a map that is right)
  <path>.gm  u8 x2   the mean place on the metallicity scale of those with a value (1 to 255: 0 is read as not yet
                     come), and their share of the cell's stars, of 255
  <path>.ga  u8 x2   the same for age

A map's cell holds the light of every star in it, the tile's own and all the tiles' below (build_tiles.py, MAP), so
its numbers are counted the same way: a tile's own stars, then each child's cells added into the cells of the parent
they lie in. Counted by stars, not light: the glow stands for the many stars too faint to draw, and by light the
giants would decide every cell. Tiles are read children first, so a child's sums wait only until its parent is done.
"""
import pathlib
import sys
import time

import numpy as np

from build_tiles import STAR, cell_of, read_index

FIELDS = 9   # stars; the four types; with a metallicity, their places summed; with an age, their places summed


def tile_sums(tdir, mdir, t, grid, kids):
    """A tile's map's cells and their sums: its own stars, and its children's cells added in."""
    data = (tdir / f"{t['path']}.bin").read_bytes()
    n = t["map_cells"]
    cells = np.frombuffer(data, "<u2", n).astype(np.int64)
    stars = np.frombuffer(data, STAR, t["count"], t["map_bytes"])
    types = np.fromfile(tdir / f"{t['path']}.t", np.uint8)
    mh = np.fromfile(mdir / f"{t['path']}.m", np.uint8)
    age = np.fromfile(mdir / f"{t['path']}.a", np.uint8)
    if not (len(types) == len(mh) == len(age) == t["count"]):
        raise ValueError(f"tile {t['path']}: {t['count']} stars, side files of {len(types)}, {len(mh)}, {len(age)}")
    sums = np.zeros((n, FIELDS))
    if t["count"]:
        lo = t["centre"] - t["half"]
        pos = np.stack([stars["x"], stars["y"], stars["z"]], axis=1).astype(np.float64)
        ijk = cell_of(pos, lo, 2 * t["half"] / grid, grid)
        at = place(cells, (ijk[:, 0] * grid + ijk[:, 1]) * grid + ijk[:, 2], t["path"])
        kind = (types & 3).astype(np.int64)
        cols = [np.ones(len(at)), *(kind == k for k in range(4)),
                mh > 0, np.where(mh > 0, (mh.astype(np.float64) - 1) / 254, 0), age > 0, np.where(age > 0, (age.astype(np.float64) - 1) / 254, 0)]
        for f, w in enumerate(cols):
            sums[:, f] += np.bincount(at, weights=np.asarray(w, np.float64), minlength=n)
    for octant, (kc, ks) in kids:
        off = np.array([octant & 1, (octant >> 1) & 1, (octant >> 2) & 1]) * (grid // 2)
        x, y, z = kc // (grid * grid), kc // grid % grid, kc % grid
        up = ((off[0] + (x >> 1)) * grid + off[1] + (y >> 1)) * grid + off[2] + (z >> 1)
        np.add.at(sums, place(cells, up, t["path"]), ks)
    return cells, sums


def place(cells, ids, path):
    at = np.searchsorted(cells, ids)
    if len(ids) and (at.max() >= len(cells) or (cells[at] != ids).any()):
        raise ValueError(f"tile {path}: a star or a child's cell lies in no cell of the map")
    return at


def encode(sums):
    """The three files' bytes: .gt, .gm, .ga."""
    n = np.maximum(sums[:, 0], 1)
    out = {".gt": np.round(sums[:, 1:5] / n[:, None] * 255).astype(np.uint8)}
    for ext, f in ((".gm", 5), (".ga", 7)):
        has = sums[:, f]
        mean = np.round(np.where(has > 0, sums[:, f + 1] / np.maximum(has, 1), 0) * 255)
        out[ext] = np.stack([np.maximum(mean, 1), np.round(has / n * 255)], axis=1).astype(np.uint8)
    return {k: v.tobytes() for k, v in out.items()}


def tree(tiles_build, maps_build, out_build, name):
    tdir, mdir, odir = tiles_build / name, maps_build / name, out_build / name
    head, tiles = read_index((tdir / "index.bin").read_bytes())
    grid = head["grid"]
    odir.mkdir(parents=True, exist_ok=True)
    waiting = {}   # a tile's index: its children's cells and sums, until it is done
    t0, cells_all, stars_root = time.time(), 0, 0
    for i in range(len(tiles) - 1, -1, -1):        # children come after their parent in the index
        t = tiles[i]
        cells, sums = tile_sums(tdir, mdir, t, grid, waiting.pop(i, []))
        if t["map_cells"]:
            for ext, data in encode(sums).items():
                (odir / f"{t['path']}{ext}.part").write_bytes(data)
                (odir / f"{t['path']}{ext}.part").rename(odir / f"{t['path']}{ext}")
        cells_all += len(cells)
        if t["parent"] >= 0:
            waiting.setdefault(t["parent"], []).append((t["octant"], (cells, sums)))
        else:
            stars_root += int(sums[:, 0].sum())
        if i % 2000 == 0:
            print(f"  {name}: {len(tiles) - i:,} of {len(tiles):,} tiles, {time.time() - t0:.0f} s", flush=True)
    if stars_root != head["stars"]:
        raise ValueError(f"tree {name}: the root's cells count {stars_root:,} stars, the tree has {head['stars']:,}")
    print(f"  {name}: {len(tiles):,} tiles, {cells_all:,} cells, {stars_root:,} stars counted, {time.time() - t0:.0f} s")


def main():
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    tiles_build, maps_build, out_build = (pathlib.Path(a).resolve() for a in sys.argv[1:])
    for name in sorted(p.name for p in tiles_build.iterdir() if (p / "index.bin").is_file()):
        tree(tiles_build, maps_build, out_build, name)


if __name__ == "__main__":
    main()
