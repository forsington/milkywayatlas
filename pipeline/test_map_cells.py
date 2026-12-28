"""Checks of the maps' glow (map_cells.py), on made-up stars.   uv run test_map_cells.py"""
import pathlib
import tempfile

import numpy as np

import build_tiles as T
import map_cells as C
import map_counts as M

K, PAGE, FOLD, GRID = 512, 64, 64, 8
rng = np.random.default_rng(99)


def made_up(n):
    """A clump round the Sun and a haze far out, so the tree is several levels deep."""
    stars = np.zeros(n, dtype=T.STAR)
    spread = np.where(rng.random(n) < 0.8, 300.0, 9000.0)
    for axis in "xyz":
        stars[axis] = np.clip(rng.normal(0, 1, n) * spread, -40000, 80000).astype(np.float32)
    code = rng.integers(8000, 28000, n).astype(np.uint32)
    stars["p"] = code | (rng.integers(0, 256, n).astype(np.uint32) << 16)
    return stars


n = 12000
stars = made_up(n)
types = rng.integers(0, 256, n).astype(np.uint8)
mh = np.where(rng.random(n) < 0.6, rng.integers(1, 256, n), 0).astype(np.uint8)   # 0: no value
age = np.where(rng.random(n) < 0.2, rng.integers(1, 256, n), 0).astype(np.uint8)
tiles = T.maps(stars, T.sums(stars, T.build(stars, tile_stars=K, fold=FOLD), page_stars=PAGE), grid=GRID)
assert len(tiles) > 8 and max(t["level"] for t in tiles) >= 3, "a deeper tree"

with tempfile.TemporaryDirectory() as tmp:
    tmp = pathlib.Path(tmp)
    T.write(stars, tiles, tmp / "tiles", types=types, tile_stars=K, fold=FOLD, page_stars=PAGE)
    build = next((tmp / "tiles").glob("stars-*"))
    (tmp / "maps" / "v").mkdir(parents=True)
    for t in tiles:   # value_maps.py's side files: a byte a star, in the tile's order
        mh[t["rows"]].tofile(tmp / "maps" / "v" / f"{t['path']}.m")
        age[t["rows"]].tofile(tmp / "maps" / "v" / f"{t['path']}.a")
    C.tree(build, tmp / "maps", tmp / "glow", "v")

    # each tile's files against its cube's stars counted directly: its own and every tile's below it
    pos = np.stack([stars["x"], stars["y"], stars["z"]], axis=1).astype(np.float64)
    worst = 0
    for t in tiles:
        rows = np.concatenate([u["rows"] for u in tiles if u["path"].startswith(t["path"])])
        lo = t["centre"] - t["half"]
        ijk = T.cell_of(pos[rows], lo, 2 * t["half"] / GRID, GRID)
        cell = (ijk[:, 0] * GRID + ijk[:, 1]) * GRID + ijk[:, 2]
        cells = np.unique(cell)
        assert len(cells) == t["map_cells"], f"{t['path']}: the map's cells"
        gt = np.fromfile(tmp / "glow" / "v" / f"{t['path']}.gt", np.uint8).reshape(-1, 4).astype(int)
        gm = np.fromfile(tmp / "glow" / "v" / f"{t['path']}.gm", np.uint8).reshape(-1, 2).astype(int)
        ga = np.fromfile(tmp / "glow" / "v" / f"{t['path']}.ga", np.uint8).reshape(-1, 2).astype(int)
        assert len(gt) == len(gm) == len(ga) == len(cells), f"{t['path']}: a record a cell"
        at = np.searchsorted(cells, cell)
        count = np.bincount(at, minlength=len(cells))
        for k in range(4):
            share = np.bincount(at, weights=(types[rows] & 3) == k, minlength=len(cells)) / count
            worst = max(worst, np.abs(gt[:, k] - share * 255).max())
        assert (gt.sum(axis=1) > 0).all(), f"{t['path']}: a cell with no type"
        for v, g in ((mh[rows], gm), (age[rows], ga)):
            has = np.bincount(at, weights=v > 0, minlength=len(cells))
            mean = np.bincount(at, weights=np.where(v > 0, (v - 1) / 254, 0), minlength=len(cells)) / np.maximum(has, 1)
            worst = max(worst, np.abs(g[:, 1] - has / count * 255).max())
            worst = max(worst, np.abs(g[has > 0, 0] - np.maximum(mean[has > 0] * 255, 1)).max())
            assert (g[:, 0] >= 1).all(), f"{t['path']}: a mean of 0 reads as not yet come"
    assert worst <= 0.5 + 1e-9, f"off by {worst} of 255"

    # the Maps panel's counts (map_counts.py): every star of the tree, by type
    got = M.count_tree(build / "v")
    assert got["stars"] == n, got
    assert got["types"] == {name: int(((types & 3) == k).sum()) for k, name in enumerate(M.NAMES)}, got

    # and the bytes each map and the whole tree can download, each file counted once, from the first folder that has it
    (tmp / "glow" / "v" / "notes.txt").write_text("not served")
    (tmp / "glow" / "v" / "index.bin").write_bytes(b"\0" * 7)   # the tiles' own comes first
    size = lambda d, x: sum(f.stat().st_size for f in (tmp / d / "v").glob(f"*{x}"))
    got = M.tree_bytes([build, tmp / "maps", tmp / "glow", tmp / "nowhere"], "v")
    assert got == {"type": size(build, ".t") + size("glow", ".gt"), "mh": size("maps", ".m") + size("glow", ".gm"),
                   "age": size("maps", ".a") + size("glow", ".ga"),
                   "all": sum(f.stat().st_size for f in (build / "v").iterdir())
                   + sum(f.stat().st_size for d in ("maps", "glow") for f in (tmp / d / "v").glob("r*"))}, got
    assert got["type"] > 0 and got["mh"] > 0 and got["all"] > got["type"] + got["mh"] + got["age"], got

    # a side file of the wrong length is refused
    t = tiles[-1]
    (tmp / "maps" / "v" / f"{t['path']}.m").write_bytes(b"\0")
    try:
        C.tree(build, tmp / "maps", tmp / "glow2", "v")
    except ValueError:
        pass
    else:
        raise SystemExit("a short side file passed")

print(f"map cells: {len(tiles)} tiles, every cell's types, metallicity and age within rounding")
