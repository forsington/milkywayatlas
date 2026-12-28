"""The glow by the certainty slider: how much of each light-map cell's light comes from stars whose parallax is sure
within each of a few steps of the slider, so the viewer's glow shows only the stars the slider lets through, as its
points and its counter do (1.4 smoke test round 7, 2026-12-27).

    uv run map_shares.py <tiles build> <out build>
    e.g. uv run map_shares.py ../data/layers-1.4/all-farstars/stars-<b> ../data/maps-1.4/shares-farstars/stars-<b>

Reads, for each tree (v, e), index.bin and each tile's .bin (its map's cell numbers and its stars' records). Writes
into <out build>/<tree>/ only, a file a tile, served beside the tiles' other side files:

  <path>.gq  u8 x STEPS a cell of the tile's map, in the map's order: for each step j, the share of the cell's light
             from stars whose certainty byte (the top byte of a star's packed word) is at most Q[j], as
             1 + round(254 * sqrt(share)): never 0, which the viewer reads as not yet come, and the root keeps the
             small shares of far cells (a share of 1/64,516 is a step). Four bytes a cell, one word on the GPU

The viewer reads the share at the slider's certainty byte between two steps, linearly, and from the last step to 255
(every star, "any") up to 1. The share by step is near enough linear in the byte for that: the whole Measured tree's
light at 1, 1.8, 3.2, 5.6 and 10 % is 0.29, 0.36, 0.42, 0.48 and 0.57 of it. An Estimated star (tree e) goes by its certainty byte too: it still says how well the parallax alone
would place the star (build_layers.py), and the points and the counter go by the same byte, so the glow does as well.

A map's cell holds the light of every star in it, the tile's own and all the tiles' below (build_tiles.py, MAP), so the
shares are summed the same way: a tile's own stars, then each child's cells added into the cells of the parent they
lie in, by light (10^(-0.4 M), as the map's). Tiles are read children first, as map_cells.py does.
"""
import pathlib
import sys
import time

import numpy as np

from build_tiles import STAR, cell_of, light_of, read_index


def q_from_rel(rel):
    """The certainty byte of a relative parallax error, as viewer/stars-control.ts has it."""
    return int(max(0, min(255, round((np.log10(rel) + 3) / 3.5 * 255))))


# the steps: the slider's 1 %, 3.2 %, 10 % and 100 % (the viewer keeps the same list, viewer/tiles.ts SHARE_Q)
Q = [q_from_rel(r) for r in (0.01, 0.0316, 0.1, 1.0)]
STEPS = len(Q)


def tile_sums(tdir, t, grid, kids):
    """A tile's map's cells and their sums: the light, and the light at or below each step; its own stars, then its
    children's cells added in."""
    data = (tdir / f"{t['path']}.bin").read_bytes()
    n = t["map_cells"]
    cells = np.frombuffer(data, "<u2", n).astype(np.int64)
    stars = np.frombuffer(data, STAR, t["count"], t["map_bytes"])
    sums = np.zeros((n, STEPS + 1))
    if t["count"]:
        lo = t["centre"] - t["half"]
        pos = np.stack([stars["x"], stars["y"], stars["z"]], axis=1).astype(np.float64)
        ijk = cell_of(pos, lo, 2 * t["half"] / grid, grid)
        at = place(cells, (ijk[:, 0] * grid + ijk[:, 1]) * grid + ijk[:, 2], t["path"])
        light = light_of(stars["p"] & 0xFFFF)
        q = stars["p"] >> 24
        sums[:, 0] += np.bincount(at, weights=light, minlength=n)
        for j, qj in enumerate(Q):
            sums[:, j + 1] += np.bincount(at, weights=np.where(q <= qj, light, 0.0), minlength=n)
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
    """The .gq bytes: each step's share of the cell's light, as 1 + round(254 * sqrt(share))."""
    share = np.clip(sums[:, 1:] / np.maximum(sums[:, :1], 1e-300), 0, 1)
    return (1 + np.round(np.sqrt(share) * 254)).astype(np.uint8).tobytes()


def decode(b):
    """The shares from .gq bytes, as the viewer reads them: a row a cell, a column a step."""
    return ((np.frombuffer(b, np.uint8).reshape(-1, STEPS) - 1.0) / 254.0) ** 2


def tree(tiles_build, out_build, name):
    tdir, odir = tiles_build / name, out_build / name
    head, tiles = read_index((tdir / "index.bin").read_bytes())
    grid = head["grid"]
    odir.mkdir(parents=True, exist_ok=True)
    waiting = {}   # a tile's index: its children's cells and sums, until it is done
    t0, cells_all = time.time(), 0
    for i in range(len(tiles) - 1, -1, -1):        # children come after their parent in the index
        t = tiles[i]
        cells, sums = tile_sums(tdir, t, grid, waiting.pop(i, []))
        if t["map_cells"]:
            if (np.diff(sums[:, 1:], axis=1) < -1e-9 * sums[:, :1]).any():
                raise ValueError(f"tile {t['path']}: a share falls from one step to the next")
            part = odir / f"{t['path']}.gq.part"
            part.write_bytes(encode(sums))
            part.rename(odir / f"{t['path']}.gq")
        cells_all += len(cells)
        if t["parent"] >= 0:
            waiting.setdefault(t["parent"], []).append((t["octant"], (cells, sums)))
        else:
            root = sums.sum(axis=0)
            print(f"  {name}: light by step, of the whole: " + ", ".join(f"{q} {v / root[0]:.3f}" for q, v in zip(Q, root[1:])))
        if i % 2000 == 0:
            print(f"  {name}: {len(tiles) - i:,} of {len(tiles):,} tiles, {time.time() - t0:.0f} s", flush=True)
    print(f"  {name}: {len(tiles):,} tiles, {cells_all:,} cells, {time.time() - t0:.0f} s")


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    tiles_build, out_build = (pathlib.Path(a).resolve() for a in sys.argv[1:])
    print(f"steps (certainty bytes): {Q}")
    for name in sorted(p.name for p in tiles_build.iterdir() if (p / "index.bin").is_file()):
        tree(tiles_build, out_build, name)


if __name__ == "__main__":
    main()
