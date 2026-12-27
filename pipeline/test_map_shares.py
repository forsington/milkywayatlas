"""Checks of the glow's shares by the certainty slider (map_shares.py), on made-up stars.   uv run test_map_shares.py"""
import pathlib
import re
import tempfile

import numpy as np

import build_tiles as T
import map_shares as S

K, PAGE, FOLD, GRID = 512, 64, 64, 8
rng = np.random.default_rng(169)


def made_up(n):
    """A clump round the Sun and a haze far out, so the tree is several levels deep; certainty bytes all over."""
    stars = np.zeros(n, dtype=T.STAR)
    spread = np.where(rng.random(n) < 0.8, 300.0, 9000.0)
    for axis in "xyz":
        stars[axis] = np.clip(rng.normal(0, 1, n) * spread, -40000, 80000).astype(np.float32)
    code = rng.integers(8000, 28000, n).astype(np.uint32)
    q = rng.integers(0, 256, n).astype(np.uint32)
    stars["p"] = code | (rng.integers(0, 256, n).astype(np.uint32) << 16) | (q << 24)
    return stars


# the viewer keeps the same steps
src = (pathlib.Path(__file__).resolve().parents[1] / "viewer" / "tiles.ts").read_text()
m = re.search(r"SHARE_Q = \[([0-9, ]+)\]", src)
assert m and [int(v) for v in m.group(1).split(",")] == S.Q, f"viewer/tiles.ts SHARE_Q is not {S.Q}"
assert S.Q == sorted(S.Q) and S.Q[0] == 73 and S.Q[-1] < 255 and S.STEPS == 4, S.Q   # 73: the slider's 1 %; a word a cell

n = 12000
stars = made_up(n)
tiles = T.maps(stars, T.sums(stars, T.build(stars, tile_stars=K, fold=FOLD), page_stars=PAGE), grid=GRID)
assert len(tiles) > 8 and max(t["level"] for t in tiles) >= 3, "a deeper tree"

with tempfile.TemporaryDirectory() as tmp:
    tmp = pathlib.Path(tmp)
    T.write(stars, tiles, tmp / "tiles", tile_stars=K, fold=FOLD, page_stars=PAGE)
    build = next((tmp / "tiles").glob("stars-*"))
    S.tree(build, tmp / "shares", "v")

    # each tile's file against its cube's stars summed directly: its own and every tile's below it
    pos = np.stack([stars["x"], stars["y"], stars["z"]], axis=1).astype(np.float64)
    light = T.light_of(stars["p"] & 0xFFFF)
    q = stars["p"] >> 24
    worst = 0.0
    for t in tiles:
        rows = np.concatenate([u["rows"] for u in tiles if u["path"].startswith(t["path"])])
        lo = t["centre"] - t["half"]
        ijk = T.cell_of(pos[rows], lo, 2 * t["half"] / GRID, GRID)
        cell = (ijk[:, 0] * GRID + ijk[:, 1]) * GRID + ijk[:, 2]
        cells = np.unique(cell)
        b = (tmp / "shares" / "v" / f"{t['path']}.gq").read_bytes()
        assert len(b) == len(cells) * S.STEPS, f"{t['path']}: a record a cell"
        assert min(b) >= 1, f"{t['path']}: a 0 reads as not yet come"
        got = S.decode(b)
        at = np.searchsorted(cells, cell)
        whole = np.bincount(at, weights=light[rows], minlength=len(cells))
        for j, qj in enumerate(S.Q):
            want = np.bincount(at, weights=np.where(q[rows] <= qj, light[rows], 0), minlength=len(cells)) / whole
            # within half a step of the square root's scale
            worst = max(worst, np.abs(np.sqrt(got[:, j]) * 254 - np.sqrt(want) * 254).max())
        assert (np.diff(got, axis=1) >= 0).all(), f"{t['path']}: a share falls from one step to the next"
    assert worst <= 0.5 + 1e-9, f"off by {worst} of 254"

    # a step whose stars are all past it: none of the cell's light; all at or below it: all of it
    assert S.decode(S.encode(np.array([[2.0] + [0.0] * S.STEPS])))[0].max() == 0
    assert S.decode(S.encode(np.array([[2.0] * (S.STEPS + 1)])))[0].min() == 1

print(f"map shares: {len(tiles)} tiles, every cell's light by certainty step within rounding")
