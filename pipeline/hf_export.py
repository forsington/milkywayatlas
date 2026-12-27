"""The atlas's stars as a plain table, for the public dataset on Hugging Face (2.0). One row a star, Parquet.

    uv run hf_export.py index                         # the Full build's plan and counts; about 3 min, kept in <out>/work
    uv run hf_export.py light                         # Light: <out>/data/light/*.parquet
    uv run hf_export.py full --shards 0,20,45         # these shards of Full, kept in <out>/data/full
    uv run hf_export.py card                          # the card, hf_dataset/README.md filled in: <out>/README.md
    uv run --with huggingface_hub hf_export.py light --upload        # to REPO below, or --upload <user>/<name>
    uv run --with huggingface_hub hf_export.py full --upload         # every shard: written, sent, deleted
    uv run --with huggingface_hub hf_export.py card --upload         # last, so the card's configs match the files

With --upload, each shard is written, sent to the dataset repo and deleted before the next, so Full (tens of GB) never
sits on the disk whole. A shard already in the repo is skipped: a stopped upload resumes with the same command. The
repo is made private when it does not exist; making it public is the owner's step. The token is huggingface_hub's
own (`hf auth login` or HF_TOKEN). Nothing is written below FREE_FLOOR of free disk.

Reads, never writes (the same variables as the dev servers, README.md):
  ATLAS_DATA        Light: stars/stars.parquet, look/star-types.bin, look/names.json   (--light)
  ATLAS_VALUES      Light's metallicity and age: card-values.parquet (value_maps.py today)   (--values)
  ATLAS_TILES       Full: the two-layer tile build, tiles.json and stars-<build>/ (build_layers.py)   (--tiles)
  ATLAS_TILE_MAPS   Full's metallicity and age: <build>/<tree>/<path>.p (value_maps.py tiles)   (--tile-maps)
  ATLAS_GAIA        gaia_source_all, for G, BP-RP, ra and dec   (--gaia)
Writes only into --out (ATLAS_HF_OUT, by default data/hf-dataset).

WHAT A ROW SAYS: what the map draws. Full's rows are the stars of the two trees, v (Measured) and e (Estimated), read
from the tiles' own files, as viewer/tiles.ts starCard reads one star: the place from the 16-byte record, the distance
range from the short card (.c), the type from .t, metallicity and age from .p; the catalogue's G, BP-RP, ra and dec
are joined from gaia_source_all on source_id. A star is a member of a cluster or galaxy as viewer/main.ts memberOf
decides it, a little more strictly (objects_of): its range is its object's (viewer/clusters.json) and it lies in the
object's cone. Its range is then the object's. A star of Light (today's
stars.parquet) keeps Light's placement (measured, uncertain or estimated) and its Hipparcos number. Light's rows are
stars.parquet's, in its order (brightest first), with what viewer/cards.py gives their cards, and their names.

FULL IN SHARDS. Rows are sorted by source_id (a record drawn from Hipparcos, its short card's id marked with bit 63,
comes last), so a shard is a range of ids, a piece of the sky (a Gaia id carries its HEALPix pixel). The index pass
reads every short card once: the stars per level-9 pixel, which sets the ranges, and which level-5 pixels each tile
holds, so a shard reads only the tiles that reach its piece of the sky. The ranges depend only on the build and
ROWS_PER_SHARD: the shard names stay the same from run to run.
"""
import argparse
import json
import multiprocessing as mp
import os
import shutil
import sys
import time
from pathlib import Path

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

import build_tiles as T
import fetch_bulk as F
import value_maps as VM

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "viewer"))
import star_types  # noqa: E402

# The dataset's repo on Hugging Face and its title: both wait on the product's name. Change them here, and the link in
# viewer/vite.config.ts (DATASET_URL); the card (hf_dataset/README.md) takes them from here
REPO = "forsington/milky-way-atlas"
TITLE = "Milky Way Atlas"
CLUSTERS = Path(os.environ.get("ATLAS_CLUSTERS") or ROOT / "viewer" / "clusters.json")   # another list: the tests
CARD = Path(__file__).resolve().parent / "hf_dataset" / "README.md"
FREE_FLOOR = 80 * 2 ** 30          # the disk's free space, never less (as build_layers.py)
ROWS_PER_SHARD = 19_000_000        # about 1 GB of Parquet: 51 bytes a row on average (shards of 1.4, 2026-12-27)
ROW_GROUP = 500_000                # rows a row group: about 40 MB before compression, which the dataset viewer pages
ZSTD_LEVEL = 9
WORKERS = 4
HIP_MARK = 1 << 63
PIX9, PIX5 = 41, 49                # a Gaia id >> 41: its HEALPix level-9 pixel (nested); >> 49: level 5
SHORT = np.dtype([("id", "<u8"), ("near", "<u2"), ("far", "<u2")])
TREES = {"v": "Measured", "e": "Estimated"}            # viewer/tiles.ts TREE_NAMES
PLACEMENTS = ["measured", "uncertain", "estimated", "object"]
STAR_TYPES = {"main": "main sequence", "subgiant": "subgiant", "giant": "giant", "white": "white dwarf"}
TYPE_NAMES = [STAR_TYPES[n] for n in star_types.NAMES]  # bits 0-1 of a type byte
MH_FROM = [VM.ORIGIN_NAMES[k] for k in sorted(VM.ORIGIN_NAMES)]     # origin codes 1, 2, 3
GAIA_COLS = ["source_id", "ra", "dec", "phot_g_mean_mag", "bp_rp"]
# A member's range is its object's, on the short card to 1 part in 65,535 of its distance: within 3e-5 of the object's.
# viewer/main.ts memberOf allows 1e-3, which also takes in about 150 stars of the field whose own ranges happen to fall
# that close to an open cluster's (measured on the 1.4 build: one to a few stars each for 69 clusters that the purity
# test dropped). 1e-4 keeps every member and none of those
MATCH = 1e-4


def env_path(name, default):
    return Path(os.environ.get(name) or default)


def step(text):
    print(f"[{time.strftime('%H:%M:%S')}] {text}", flush=True)


def dictionary(codes, names, index_type=pa.int8()):
    """A dictionary column from codes into names; a code below 0 is null."""
    codes = np.asarray(codes)
    idx = pa.array(codes.astype(index_type.to_pandas_dtype()), mask=codes < 0, type=index_type)
    return pa.DictionaryArray.from_arrays(idx, pa.array(names, pa.string()))


def floats(a, dtype=np.float32, t=pa.float32()):
    """A float column, NaN as null."""
    a = np.asarray(a, np.float64)
    return pa.array(a.astype(dtype), mask=~np.isfinite(a), type=t)


def ints(a, valid, t):
    return pa.array(np.where(valid, a, 0).astype(t.to_pandas_dtype()), mask=~np.asarray(valid, bool), type=t)


# ------------------------------------------------------------------------------------------------ the columns

def schema(light):
    obj = pa.dictionary(pa.int16(), pa.string())
    d8 = pa.dictionary(pa.int8(), pa.string())
    f = [("source_id", pa.int64()), ("hip", pa.int32()), ("catalogue", d8)]
    f += [] if light else [("layer", d8)]
    f += [("placement", d8), ("object", obj), ("ra", pa.float64()), ("dec", pa.float64()),
          ("x", pa.float32()), ("y", pa.float32()), ("z", pa.float32()), ("distance_pc", pa.float32()),
          ("distance_near_pc", pa.float32()), ("distance_far_pc", pa.float32()), ("phot_g_mean_mag", pa.float32()),
          ("bp_rp", pa.float32()), ("abs_mag_v", pa.float32()), ("mh", pa.float32()), ("mh_from", d8),
          ("age_gyr", pa.float32()), ("age_lo_gyr", pa.float32()), ("age_hi_gyr", pa.float32()), ("star_type", d8)]
    f += [("proper_name", pa.string()), ("designations", pa.string()), ("variable_name", pa.string())] if light else []
    return pa.schema(f)


def load_clusters(path=CLUSTERS):
    """viewer/clusters.json as arrays in its order, and its objects sorted by each end of their range."""
    lst = json.loads(Path(path).read_text())
    cl = dict(names=[c["name"] for c in lst], kinds=[c["kind"] for c in lst],
              near=np.array([c["near"] for c in lst], np.float64), far=np.array([c["far"] for c in lst], np.float64),
              u=np.array([c["u"] for c in lst], np.float64).reshape(-1, 3),
              cos=np.cos(np.radians(np.array([c["cone"] for c in lst], np.float64))))
    cl["by_near"], cl["by_far"] = np.argsort(cl["near"], kind="stable"), np.argsort(cl["far"], kind="stable")
    return cl


def objects_of(x, y, z, near, far, cl, near_open=None, far_open=None):
    """viewer/main.ts memberOf for many stars, at a tighter MATCH: the first object of clusters.json whose range the
    star's range matches within MATCH at both ends, and in whose cone the star lies; -1 for none.

    One case more than memberOf: a member is drawn where clusters.place puts it, which for some is outside the
    object's range (a cluster's ball reaches past one sigma, a third of its members; a galaxy's halo past its outline,
    a tilted disc's far edge), and the short card clips the bound they passed to the star's own distance
    (build_layers.short_card: 65535). near_open and far_open mark those stars: they are matched on the other
    end alone. A star placed by its own parallax or an estimate never has a clipped bound."""
    n = len(x)
    best = np.full(n, len(cl["names"]), np.int64)
    pos = np.stack([x, y, z], 1).astype(np.float64)
    d = np.sqrt((pos ** 2).sum(1))
    near_open = np.zeros(n, bool) if near_open is None else near_open
    far_open = np.zeros(n, bool) if far_open is None else far_open
    has_n, has_f = (near > 0) & np.isfinite(near), np.isfinite(far)
    for rows, key, order, other in ((np.flatnonzero(has_n & has_f & ~near_open & ~far_open), near, "by_near", "far"),
                                    (np.flatnonzero(has_n & far_open & ~near_open), near, "by_near", None),
                                    (np.flatnonzero(has_f & near_open & ~far_open), far, "by_far", None)):
        if not len(rows) or not len(cl["names"]):
            continue
        o = cl[order]
        ends = cl["near" if order == "by_near" else "far"][o]
        k_ = key[rows]
        lo = np.searchsorted(ends, k_ / (1 + MATCH), "left")
        hi = np.searchsorted(ends, k_ / (1 - MATCH), "right")
        for k in range(int((hi - lo).max())):
            has = np.flatnonzero(lo + k < hi)
            j = o[lo[has] + k]
            r = rows[has]
            fit = (np.abs(k_[has] / ends[lo[has] + k] - 1) < MATCH) & ((pos[r] * cl["u"][j]).sum(1) / d[r] >= cl["cos"][j])
            if other:
                fit &= np.abs(far[r] / cl["far"][j] - 1) < MATCH
            best[r[fit]] = np.minimum(best[r[fit]], j[fit])
    return np.where(best < len(cl["names"]), best, -1)


def values_columns(p):
    """Metallicity, its origin, age and its bounds (Gyr) from value_maps.py's 8 bytes a star."""
    p = np.asarray(p, np.uint16).reshape(-1, 4)
    mh, org, age = VM.decode(p)
    bound = lambda k: np.where(p[:, k] != VM.NONE16, p[:, k] / 1000.0, np.nan)
    return dict(mh=floats(mh), mh_from=dictionary(np.where(org > 0, org.astype(np.int64) - 1, -1), MH_FROM),
                age_gyr=floats(age), age_lo_gyr=floats(np.where(np.isfinite(age), bound(2), np.nan)),
                age_hi_gyr=floats(np.where(np.isfinite(age), bound(3), np.nan)))


# ------------------------------------------------------------------------------------------------ Light

def placement_codes(names):
    """Light's placement column as codes into PLACEMENTS."""
    code = np.select([names == p for p in PLACEMENTS[:3]], [0, 1, 2], -1).astype(np.int8)
    if (code < 0).any():
        raise ValueError(f"a placement not known here: {sorted(set(names[code < 0]))[:3]}")
    return code


def codes_of(values, names):
    u, inv = np.unique(values, return_inverse=True)
    return np.array([names.index(x) for x in u], np.int8)[inv]


def light_catalogues(stars):
    """The catalogues Light's records are drawn from, Gaia DR4 first."""
    cats = set(pq.read_table(stars, columns=["catalogue"])["catalogue"].unique().to_pylist())
    return sorted(cats, key=lambda c: (not c.startswith("Gaia"), c))


class Light:
    """Light's stars.parquet and its side files, and the lookups Full needs from it: a star of today's atlas by its
    Gaia id (a record drawn from Gaia) or its Hipparcos number (a record drawn from Hipparcos)."""
    COLS = ["catalogue", "source_id", "hip", "ra_used", "dec_used", "phot_g_mean_mag", "bp_rp", "x", "y", "z",
            "distance_pc", "distance_near_pc", "distance_far_pc", "parallax_used", "parallax_allowed_error",
            "allowed_relative_error", "abs_mag_v", "placement", "measured_placement", "member", "member_near_pc",
            "member_far_pc"]

    def __init__(self, folder, values=None):
        self.folder = Path(folder)
        self.stars = self.folder / "stars" / "stars.parquet"
        self.look = self.folder / "look"
        self.values = Path(values) / "card-values.parquet" if values else None
        self.count = pq.ParquetFile(self.stars).metadata.num_rows

    def lookups(self, work):
        """Sorted lookups into work (made once): Gaia ids and Hipparcos numbers to rows, each row's placement code,
        catalogue code and Hipparcos number, and the drawn Hipparcos records' own columns."""
        work = Path(work)
        if (work / "light_done").exists():
            return
        work.mkdir(parents=True, exist_ok=True)
        t = pq.read_table(self.stars, columns=["catalogue", "source_id", "hip", "placement", "ra_used", "dec_used",
                                               "phot_g_mean_mag", "bp_rp"])
        cat = t["catalogue"].to_numpy(zero_copy_only=False).astype(str)
        cats = light_catalogues(self.stars)
        gaia = cat == "Gaia DR4"
        sid = t["source_id"].fill_null(-1).to_numpy().astype(np.int64)
        hip = t["hip"].fill_null(0).to_numpy().astype(np.int64)
        rows = np.flatnonzero(gaia)
        o = np.argsort(sid[rows], kind="stable")
        np.save(work / "light_gaia_ids.npy", sid[rows][o])
        np.save(work / "light_gaia_rows.npy", rows[o])
        hrows = np.flatnonzero(~gaia)
        o = np.argsort(hip[hrows], kind="stable")
        np.save(work / "light_hip_ids.npy", hip[hrows][o])
        np.save(work / "light_hip_rows.npy", hrows[o])
        pl = t["placement"].to_numpy(zero_copy_only=False).astype(str)
        np.save(work / "light_placement.npy", placement_codes(pl))
        np.save(work / "light_catalogue.npy", codes_of(cat, cats))
        np.save(work / "light_hip.npy", hip.astype(np.int32))
        sub = t.take(pa.array(hrows))
        hp = {c: sub[c].to_numpy(zero_copy_only=False) for c in ("ra_used", "dec_used", "phot_g_mean_mag", "bp_rp")}
        hp["source_id"] = sub["source_id"].fill_null(-1).to_numpy()
        hp["row"] = hrows
        np.savez(work / "light_hip_records.npz", **{k: np.asarray(v, np.float64 if k not in ("source_id", "row") else np.int64)
                                                    for k, v in hp.items()})
        (work / "light_catalogues.json").write_text(json.dumps(cats))
        (work / "light_done").write_text("")

    def value_arrays(self):
        """card-values.parquet as arrays by row: NaN and -1 where a star has no value."""
        n = self.count
        out = {k: np.full(n, np.nan, np.float32) for k in ("mh", "age", "age_lo", "age_hi")}
        out["mh_from"] = np.full(n, -1, np.int8)
        if not self.values or not self.values.exists():
            return out
        f = pq.ParquetFile(self.values)
        for b in f.iter_batches(batch_size=2_000_000):
            r = b.column("row").to_numpy()
            for k in ("mh", "age", "age_lo", "age_hi"):
                out[k][r] = b.column(k).to_numpy(zero_copy_only=False)
            src = b.column("mh_from").to_numpy(zero_copy_only=False)
            out["mh_from"][r] = np.select([src == m for m in MH_FROM], range(len(MH_FROM)), -1)
        return out

    def names(self):
        """Names by Hipparcos number, as viewer/cards.py puts them on a card: the proper name (the IAU's, else
        Hipparcos Table 6's), the Bayer and Flamsteed designations, the variable star name."""
        out = {}
        for e in json.loads((self.look / "names.json").read_text()):
            if not e.get("hip"):
                continue
            n = out.setdefault(e["hip"], {"iau": [], "common": [], "bayer": [], "variable": []})
            s = e["source"]
            key = "iau" if s.startswith("IAU") else "common" if "Table 6" in s else "bayer" if "Table 4" in s else \
                "variable" if "Table 5" in s else None
            if key and e["label"] not in n[key]:
                n[key].append(e["label"])
        return {h: ((n["iau"] or n["common"] or [None])[0], ", ".join(n["bayer"]) or None, ", ".join(n["variable"]) or None)
                for h, n in out.items()}

    def batches(self, cl, batch=1_000_000):
        """Light's rows as tables of schema(light=True), in file order."""
        values = self.value_arrays()
        names = self.names()
        types = np.memmap(self.look / "star-types.bin", np.uint8, "r")
        if len(types) != self.count:
            raise ValueError("star-types.bin and stars.parquet differ in length")
        obj_index = {n: i for i, n in enumerate(cl["names"])}
        f = pq.ParquetFile(self.stars)
        cats = light_catalogues(self.stars)
        at = 0
        for b in f.iter_batches(batch_size=batch, columns=self.COLS):
            n = b.num_rows
            col = lambda c: b.column(c).to_numpy(zero_copy_only=False)
            cat = col("catalogue").astype(str)
            hip_v = b.column("hip").is_valid().to_numpy(zero_copy_only=False)
            hip = b.column("hip").fill_null(0).to_numpy()
            sid_v = b.column("source_id").is_valid().to_numpy(zero_copy_only=False)
            sid = b.column("source_id").fill_null(0).to_numpy()
            member = b.column("member").to_pylist()
            obj = np.array([obj_index.get(m, -2) if m is not None else -1 for m in member], np.int64)
            if (obj == -2).any():
                raise ValueError(f"a member of an object not in {CLUSTERS.name}")
            code = np.where(obj >= 0, 3, placement_codes(col("placement").astype(str)))
            near, far = light_range(b)
            r = np.arange(at, at + n)
            nm = [names.get(int(h)) if v else None for h, v in zip(hip, hip_v)]
            cols = dict(
                source_id=ints(sid, sid_v, pa.int64()), hip=ints(hip, hip_v, pa.int32()),
                catalogue=dictionary(codes_of(cat, cats), cats),
                placement=dictionary(code, PLACEMENTS), object=dictionary(obj, cl["names"], pa.int16()),
                ra=floats(col("ra_used"), np.float64, pa.float64()), dec=floats(col("dec_used"), np.float64, pa.float64()),
                x=floats(col("x")), y=floats(col("y")), z=floats(col("z")), distance_pc=floats(col("distance_pc")),
                distance_near_pc=floats(near), distance_far_pc=floats(far),
                phot_g_mean_mag=floats(col("phot_g_mean_mag")), bp_rp=floats(col("bp_rp")),
                abs_mag_v=floats(col("abs_mag_v")),
                mh=floats(values["mh"][r]), mh_from=dictionary(values["mh_from"][r], MH_FROM),
                age_gyr=floats(values["age"][r]), age_lo_gyr=floats(np.where(np.isfinite(values["age"][r]), values["age_lo"][r], np.nan)),
                age_hi_gyr=floats(np.where(np.isfinite(values["age"][r]), values["age_hi"][r], np.nan)),
                star_type=dictionary(np.asarray(types[at:at + n]) & 3, TYPE_NAMES),
                proper_name=pa.array([x[0] if x else None for x in nm], pa.string()),
                designations=pa.array([x[1] if x else None for x in nm], pa.string()),
                variable_name=pa.array([x[2] if x else None for x in nm], pa.string()))
            at += n
            yield pa.table(cols, schema=schema(light=True))


def light_range(b):
    """viewer/range.ts rangeOf for a batch of Light's rows: (near, far) in pc, NaN where there is none to draw and a
    far end of NaN where it is open (no far limit)."""
    col = lambda c: np.asarray(b.column(c).to_numpy(zero_copy_only=False), np.float64)
    d = col("distance_pc")
    est = b.column("placement").to_numpy(zero_copy_only=False).astype(str) == "estimated"
    mn, mf = col("member_near_pc"), col("member_far_pc")
    plx, allowed = col("parallax_used"), col("parallax_allowed_error")
    allowed = np.where(np.isfinite(allowed), allowed, col("allowed_relative_error") * plx)
    with np.errstate(divide="ignore", invalid="ignore"):
        near = np.where(mn > 0, mn, np.where(est, col("distance_near_pc"), 1000 / (plx + allowed)))
        far = np.where(mn > 0, mf, np.where(est, np.where(np.isfinite(col("distance_far_pc")), col("distance_far_pc"), np.inf),
                                            np.where(allowed < plx, 1000 / (plx - allowed), np.inf)))
    ok = (d > 0) & (near > 0) & (far >= d)
    return np.where(ok, near, np.nan), np.where(ok & np.isfinite(far), far, np.nan)


# ------------------------------------------------------------------------------------------------ Full

class Build:
    """A two-layer tile build (build_layers.py) and its side files (value_maps.py tiles)."""

    def __init__(self, tiles, tile_maps):
        pointer = json.loads((Path(tiles) / "tiles.json").read_text())
        self.name = pointer["build"]
        if not T.BUILD.fullmatch(self.name):
            raise ValueError("tiles.json names no build")
        self.dir = Path(tiles) / self.name
        self.maps = Path(tile_maps) / self.name if tile_maps else None
        self.trees = pointer.get("trees") or ["v"]
        self.tiles = []                            # (tree, tile) in tree order, then index order
        for tree in self.trees:
            _, index = T.read_index((self.dir / tree / "index.bin").read_bytes())
            self.tiles += [(tree, dict(path=t["path"], count=t["count"], row=t["row"], map_bytes=t["map_bytes"]))
                           for t in index]
        self.stars = sum(t["count"] for _, t in self.tiles)
        self.args = (str(tiles), str(tile_maps) if tile_maps else None)   # what a worker opens it with

    def read(self, g, pick=None):
        """The stars of tile g, or of its rows pick: the short card, the record, the type byte and the values."""
        tree, t = self.tiles[g]
        base = self.dir / tree / t["path"]
        c = np.fromfile(f"{base}.c", SHORT)
        if len(c) != t["count"]:
            raise ValueError(f"{base}.c holds {len(c):,} stars, the index {t['count']:,}")
        rec = np.memmap(f"{base}.bin", T.STAR, "r", offset=t["map_bytes"], shape=(t["count"],))
        ty = np.memmap(f"{base}.t", np.uint8, "r") if t["count"] else np.zeros(0, np.uint8)
        p = self.maps / tree / f"{t['path']}.p" if self.maps else None
        if p and p.exists():
            pv = np.fromfile(p, np.uint16).reshape(-1, 4)
        else:                                       # no side files: no metallicity, no age
            pv = np.full((t["count"], 4), VM.NONE16, np.uint16)
            pv[:, 0] = 0
        sel = slice(None) if pick is None else pick
        return dict(c=c[sel], rec=np.asarray(rec[sel]), t=np.asarray(ty[sel]), p=pv[sel],
                    row=(t["row"] + np.arange(t["count"]))[sel])


def card_ranges(rec, c):
    """The distance and its range as viewer/tiles.ts starCard has them: d from the record's place, the bounds from the
    short card (near: NaN for none; far: inf for no far limit)."""
    d = np.sqrt(rec["x"].astype(np.float64) ** 2 + rec["y"].astype(np.float64) ** 2 + rec["z"].astype(np.float64) ** 2)
    n, f = c["near"].astype(np.float64), c["far"].astype(np.float64)
    with np.errstate(divide="ignore"):
        return d, np.where(n > 0, d * n / 65535, np.nan), np.where(f > 0, d * 65535 / np.where(f > 0, f, 1), np.inf)


_W = {}


def _worker_init(build_args, work):
    _W["build"] = Build(*build_args)
    _W["cl"] = load_clusters()
    _W.update({k: np.load(Path(work) / f"light_{k}.npy", mmap_mode="r") for k in
               ("gaia_ids", "gaia_rows", "hip_ids", "hip_rows", "placement")})


def light_rows(ids):
    """The row of Light of each short card's id (-1: not a star of Light): Gaia ids among Light's Gaia records,
    marked Hipparcos numbers among its Hipparcos records."""
    out = np.full(len(ids), -1, np.int64)
    hip = (ids >> np.uint64(63)).astype(bool)
    for m, keys, rows, k in ((~hip, _W["gaia_ids"], _W["gaia_rows"], ids.astype(np.int64)),
                             (hip, _W["hip_ids"], _W["hip_rows"], (ids & np.uint64(HIP_MARK - 1)).astype(np.int64))):
        w = np.flatnonzero(m)
        if len(w) and len(keys):
            i = np.minimum(np.searchsorted(keys, k[w]), len(keys) - 1)
            hit = keys[i] == k[w]
            out[w[hit]] = rows[i[hit]]
    return out


def placements(tree, ids, rec, c):
    """Each star's placement code and object (-1: none), and its row of Light (-1: none)."""
    d, near, far = card_ranges(rec, c)
    obj = objects_of(rec["x"], rec["y"], rec["z"], near, far, _W["cl"], c["near"] == 65535, c["far"] == 65535)
    lr = light_rows(ids)
    code = np.full(len(ids), 0 if tree == "v" else 2, np.int8)
    if tree == "v":
        code = np.where(lr >= 0, np.asarray(_W["placement"])[np.maximum(lr, 0)], code)
    return np.where(obj >= 0, 3, code).astype(np.int8), obj, lr


def _scan_tile(g):
    """The index pass for one tile: its stars by level-9 pixel, its level-5 pixels, its marked Hipparcos records,
    and its counts by placement and by object."""
    b = _W["build"]
    s = b.read(g)
    ids = s["c"]["id"]
    hip = (ids >> np.uint64(63)).astype(bool)
    p9, n9 = np.unique(ids[~hip] >> np.uint64(PIX9), return_counts=True)
    p5 = np.unique(ids[~hip] >> np.uint64(PIX5))
    code, obj, _ = placements(b.tiles[g][0], ids, s["rec"], s["c"])
    return g, p9, n9, p5, int(hip.sum()), np.bincount(code, minlength=4), np.bincount(obj[obj >= 0], minlength=len(_W["cl"]["names"]))


class Plan:
    """The index pass's result for a build: the shards' id ranges, which tiles each reads, and the counts."""

    def __init__(self, out, build, light, workers=WORKERS, rows_per_shard=ROWS_PER_SHARD, tiles_args=None):
        self.work = Path(out) / "work" / build.name
        self.work.mkdir(parents=True, exist_ok=True)
        light.lookups(self.work)
        f = self.work / "index.npz"
        if not f.exists():
            self._scan(build, workers, tiles_args)
        z = np.load(f)
        self.hist9, self.pix5, self.pix5_tile, self.hip_tiles = z["hist9"], z["pix5"], z["pix5_tile"], z["hip_tiles"]
        self.stats = json.loads((self.work / "stats.json").read_text())
        cum = np.cumsum(self.hist9)
        total = int(cum[-1]) + self.stats["hip_records"]
        n = max(1, round(total / rows_per_shard))
        cuts = [int(np.searchsorted(cum, k * total / n)) + 1 for k in range(1, n)]
        edges = [0] + sorted(set(cuts)) + [None]
        self.ranges = [(edges[i] << PIX9, None if edges[i + 1] is None else edges[i + 1] << PIX9) for i in range(len(edges) - 1)]

    def _scan(self, build, workers, tiles_args):
        step(f"index: the short cards of {len(build.tiles):,} tiles, {build.stars:,} stars, {workers} processes")
        t0 = time.time()
        hist9 = np.zeros(12 * 4 ** 9, np.int64)
        p5s, hip_tiles = [], []
        codes = {t: np.zeros(4, np.int64) for t in build.trees}
        cl = load_clusters()
        objs = np.zeros(len(cl["names"]), np.int64)
        with mp.get_context("spawn").Pool(workers, _worker_init, (tiles_args, str(self.work))) as pool:
            for k, (g, p9, n9, p5, nh, code, obj) in enumerate(pool.imap_unordered(_scan_tile, range(len(build.tiles)), chunksize=16)):
                hist9[p9.astype(np.int64)] += n9
                p5s.append(np.stack([p5.astype(np.int64), np.full(len(p5), g, np.int64)], 1))
                if nh:
                    hip_tiles.append(g)
                codes[build.tiles[g][0]] += code
                objs += obj
                if (k + 1) % 2000 == 0:
                    print(f"  {k + 1:,}/{len(build.tiles):,} tiles, {time.time() - t0:.0f} s", flush=True)
        p5 = np.concatenate(p5s)
        p5 = p5[np.lexsort((p5[:, 1], p5[:, 0]))]
        stats = dict(build=build.name, stars=build.stars, hip_records=int(build.stars - hist9.sum()), seconds=round(time.time() - t0),
                     by_layer={TREES[t]: dict(zip(PLACEMENTS, map(int, c))) for t, c in codes.items()},
                     objects={k: int(objs[[i for i, kk in enumerate(cl["kinds"]) if kk == k]].sum()) for k in sorted(set(cl["kinds"]))},
                     objects_with_stars=int((objs > 0).sum()),
                     largest={cl["names"][i]: int(objs[i]) for i in np.argsort(objs)[::-1][:10]},
                     per_object={cl["names"][i]: int(objs[i]) for i in np.flatnonzero(objs)})
        np.savez(self.work / "index.npz", hist9=hist9, pix5=p5[:, 0], pix5_tile=p5[:, 1], hip_tiles=np.array(hip_tiles, np.int64))
        (self.work / "stats.json").write_text(json.dumps(stats, indent=1))
        step(f"index done in {stats['seconds']} s: {stats['by_layer']}")

    def tiles_of(self, i):
        """The tiles shard i reads: those holding a star in its range of ids."""
        lo, hi = self.ranges[i]
        a = np.searchsorted(self.pix5, lo >> PIX5, "left")
        b = len(self.pix5) if hi is None else np.searchsorted(self.pix5, (hi - 1) >> PIX5, "right")
        g = np.unique(self.pix5_tile[a:b])
        return np.union1d(g, self.hip_tiles) if hi is None else g


def gaia_files(gaia, work):
    """Each file of gaia_source_all with its smallest and largest source_id, from the footers (kept in work)."""
    f = Path(work) / "gaia_files.json"
    if f.exists():
        return json.loads(f.read_text())
    out = []
    for p in sorted(Path(gaia).glob("*.parquet")):
        m = pq.ParquetFile(p).metadata
        k = m.schema.to_arrow_schema().get_field_index("source_id")
        st = [m.row_group(r).column(k).statistics for r in range(m.num_row_groups)]
        out.append([p.name, min(s.min for s in st), max(s.max for s in st)])
    f.write_text(json.dumps(out))
    return out


def gaia_join(gaia, files, ids):
    """G, BP-RP, ra and dec of these Gaia ids (sorted) from gaia_source_all. Every one has to be there."""
    lo, hi = int(ids[0]), int(ids[-1])
    parts = []
    for name, a, b in files:
        if b < lo or a > hi:
            continue
        t = pq.read_table(Path(gaia) / name, columns=GAIA_COLS)
        s = t["source_id"].to_numpy()
        i = np.minimum(np.searchsorted(ids, s), len(ids) - 1)
        keep = ids[i] == s
        if keep.any():
            parts.append({c: t[c].to_numpy(zero_copy_only=False)[keep] for c in GAIA_COLS})
    got = {c: np.concatenate([p[c] for p in parts]) for c in GAIA_COLS}
    o = np.argsort(got["source_id"], kind="stable")
    got = {c: v[o] for c, v in got.items()}
    if len(got["source_id"]) != len(ids) or not (got["source_id"] == ids).all():
        raise ValueError(f"{len(ids) - len(np.intersect1d(got['source_id'], ids)):,} ids of the build not in gaia_source_all")
    return got


def full_shard(build, plan, i, light, gaia, files):
    """Shard i of Full as a table of schema(light=False), its rows sorted by id."""
    lo, hi = plan.ranges[i]
    parts = []
    for g in plan.tiles_of(i):
        tree = build.tiles[g][0]
        c = np.fromfile(build.dir / tree / f"{build.tiles[g][1]['path']}.c", SHORT)
        ids = c["id"]
        hip = (ids >> np.uint64(63)).astype(bool)
        m = (~hip & (ids >= np.uint64(lo)) & ((ids < np.uint64(hi)) if hi is not None else True)) | (hip if hi is None else False)
        k = np.flatnonzero(m)
        if len(k):
            s = build.read(g, k)
            s["tree"] = np.full(len(k), build.trees.index(tree), np.int8)
            parts.append(s)
    s = {k: np.concatenate([p[k] for p in parts]) for k in ("c", "rec", "t", "p", "row", "tree")}
    o = np.argsort(s["c"]["id"], kind="stable")
    s = {k: v[o] for k, v in s.items()}
    ids, rec, c = s["c"]["id"], s["rec"], s["c"]
    if len(np.unique(ids)) != len(ids):
        raise ValueError(f"shard {i}: an id twice")
    code, obj, lr = np.empty(len(ids), np.int8), np.empty(len(ids), np.int64), np.empty(len(ids), np.int64)
    for t_, tree in enumerate(build.trees):
        w = np.flatnonzero(s["tree"] == t_)
        code[w], obj[w], lr[w] = placements(tree, ids[w], rec[w], c[w])
    d, near, far = card_ranges(rec, c)
    m = obj >= 0                                   # a member's range is its object's (a clipped bound is not)
    near = np.where(m, _W["cl"]["near"][np.maximum(obj, 0)], near)
    far = np.where(m, _W["cl"]["far"][np.maximum(obj, 0)], far)
    hip = (ids >> np.uint64(63)).astype(bool)
    n = len(ids)
    ra, dec, g, bprp = (np.full(n, np.nan) for _ in range(4))
    sid = np.where(hip, -1, ids.astype(np.int64))
    w = np.flatnonzero(~hip)
    if len(w):
        got = gaia_join(gaia, files, ids[w].astype(np.int64))
        ra[w], dec[w], g[w], bprp[w] = got["ra"], got["dec"], got["phot_g_mean_mag"], got["bp_rp"]
    lw = plan.work
    light_hip = np.load(lw / "light_hip.npy", mmap_mode="r")
    light_cat = np.load(lw / "light_catalogue.npy", mmap_mode="r")
    cats = json.loads((lw / "light_catalogues.json").read_text())
    hipno = np.where(lr >= 0, np.asarray(light_hip[np.maximum(lr, 0)]), 0).astype(np.int64)
    cat = np.where(lr >= 0, np.asarray(light_cat[np.maximum(lr, 0)]), cats.index("Gaia DR4")).astype(np.int64)
    w = np.flatnonzero(hip)
    if len(w):                                     # records drawn from Hipparcos: Light's columns for them
        hr = np.load(lw / "light_hip_records.npz")
        j = np.searchsorted(hr["row"], lr[w])
        if (lr[w] < 0).any() or not (hr["row"][j] == lr[w]).all():
            raise ValueError(f"shard {i}: a Hipparcos record not in Light")
        ra[w], dec[w], g[w], bprp[w] = hr["ra_used"][j], hr["dec_used"][j], hr["phot_g_mean_mag"][j], hr["bp_rp"][j]
        sid[w] = hr["source_id"][j]
        hipno[w] = (ids[w] & np.uint64(HIP_MARK - 1)).astype(np.int64)
    cols = dict(source_id=ints(sid, sid >= 0, pa.int64()), hip=ints(hipno, hipno > 0, pa.int32()),
                catalogue=dictionary(cat, cats), layer=dictionary(s["tree"], [TREES[t] for t in build.trees]),
                placement=dictionary(code, PLACEMENTS), object=dictionary(obj, _W["cl"]["names"], pa.int16()),
                ra=floats(ra, np.float64, pa.float64()), dec=floats(dec, np.float64, pa.float64()),
                x=floats(rec["x"]), y=floats(rec["y"]), z=floats(rec["z"]), distance_pc=floats(d),
                distance_near_pc=floats(near), distance_far_pc=floats(np.where(np.isfinite(near), far, np.nan)),
                phot_g_mean_mag=floats(g), bp_rp=floats(bprp), abs_mag_v=floats((rec["p"] & 0xFFFF) / 1000.0 - 15.0),
                **values_columns(s["p"]), star_type=dictionary(s["t"] & 3, TYPE_NAMES))
    return pa.table(cols, schema=schema(light=False))


# ------------------------------------------------------------------------------------------------ writing and sending

def free_bytes(folder):
    return shutil.disk_usage(folder).free


def write(tables, path, sort_by=None):
    """Tables into one Parquet file: zstd, ROW_GROUP rows a row group, statistics and the page index."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    w = None
    rows = 0
    for t in tables:
        if w is None:
            # the sorted ids as deltas: a few bytes a row where zstd alone keeps most of the eight
            text = [f.name for f in t.schema if pa.types.is_dictionary(f.type) or pa.types.is_string(f.type)]
            w = pq.ParquetWriter(tmp, t.schema, compression="zstd", compression_level=ZSTD_LEVEL, write_page_index=True,
                                 use_dictionary=text, column_encoding={sort_by: "DELTA_BINARY_PACKED"} if sort_by else None,
                                 sorting_columns=[pq.SortingColumn(t.schema.get_field_index(sort_by))] if sort_by else None)
        w.write_table(t, row_group_size=ROW_GROUP)
        rows += t.num_rows
    w.close()
    tmp.rename(path)
    return rows


class Sender:
    """The dataset repo on Hugging Face (huggingface_hub): what it holds, and one file sent at a time."""

    def __init__(self, repo):
        from huggingface_hub import HfApi
        self.api, self.repo = HfApi(), repo
        self.api.create_repo(repo, repo_type="dataset", private=True, exist_ok=True)
        self.have = set(self.api.list_repo_files(repo, repo_type="dataset"))

    def send(self, path, as_):
        self.api.upload_file(path_or_fileobj=str(path), path_in_repo=as_, repo_id=self.repo, repo_type="dataset",
                             commit_message=f"Add {as_}")
        self.have.add(as_)


def card_text(repo):
    """The card with the title and the repo filled in."""
    return CARD.read_text().replace("{TITLE}", TITLE).replace("{REPO}", repo)


def shard_name(config, i, n):
    return f"data/{config}/train-{i:05d}-of-{n:05d}.parquet"


def guard(out, need, wait=False):
    """Room for need bytes above FREE_FLOOR, with a GiB to spare. When sending, wait for it (other work on the disk
    may free space); else stop."""
    while free_bytes(out) - need < FREE_FLOOR + 2 ** 30:
        if not wait:
            raise SystemExit(f"stopped: {need / 1e9:.1f} GB more would leave under {FREE_FLOOR / 2 ** 30 + 1:.0f} GiB free")
        step(f"paused: {free_bytes(out) / 2 ** 30:.1f} GiB free, waiting for {(FREE_FLOOR + 2 ** 30 + need) / 2 ** 30:.1f}")
        time.sleep(300)


def run_light(a, sender=None):
    light = Light(a.light, a.values)
    cl = load_clusters()
    n = max(1, round(light.count / a.rows_per_shard))
    per = -(-light.count // n)
    names = [shard_name("light", i, n) for i in range(n)]
    if sender and all(x in sender.have for x in names):
        step("light: every shard is in the repo")
        return
    batches = light.batches(cl, batch=min(per, 1_000_000))
    for i, name in enumerate(names):
        guard(a.out, 2 * 10 ** 9, wait=bool(sender))
        path = Path(a.out) / name
        take, got = [], 0
        while got < per:
            t = next(batches, None)
            if t is None:
                break
            take.append(t)
            got += t.num_rows
        if not take:
            break
        if sender and name in sender.have:
            step(f"{name}: in the repo, skipped")
            continue
        t0 = time.time()
        rows = write(iter(take), path)
        step(f"{name}: {rows:,} rows, {path.stat().st_size / 1e6:,.0f} MB, {time.time() - t0:.0f} s")
        if sender:
            sender.send(path, name)
            path.unlink()


def run_full(a, sender=None):
    build = Build(a.tiles, a.tile_maps)
    light = Light(a.light, a.values)
    plan = Plan(a.out, build, light, a.workers, a.rows_per_shard, build.args)
    n = len(plan.ranges)
    step(f"full: {build.stars:,} stars in {n} shards of about {a.rows_per_shard:,}")
    if a.command == "index":
        print(json.dumps(plan.stats, indent=1))
        return
    files = gaia_files(a.gaia, plan.work)
    _worker_init(build.args, plan.work)
    shards = range(n) if a.shards is None else [int(s) for s in a.shards.split(",")]
    for i in shards:
        name = shard_name("full", i, n)
        if sender and name in sender.have:
            step(f"{name}: in the repo, skipped")
            continue
        path = Path(a.out) / name
        if path.exists() and not sender:
            step(f"{name}: on disk, kept")
            continue
        guard(a.out, 3 * 10 ** 9, wait=bool(sender))
        t0 = time.time()
        rows = write(iter([full_shard(build, plan, i, light, a.gaia, files)]), path, sort_by="source_id")
        step(f"{name}: {rows:,} rows, {path.stat().st_size / 1e6:,.0f} MB, {time.time() - t0:.0f} s")
        if sender:
            t1 = time.time()
            sender.send(path, name)
            path.unlink()
            step(f"{name}: sent in {time.time() - t1:.0f} s, deleted")


def main():
    D = F.DATA
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("command", choices=["index", "light", "full", "card"])
    p.add_argument("--upload", metavar="REPO", nargs="?", const=REPO, help=f"send to this dataset repo on Hugging Face (default {REPO})")
    p.add_argument("--shards", help="Full: these shards only, comma separated (kept on disk)")
    p.add_argument("--workers", type=int, default=WORKERS)
    p.add_argument("--rows-per-shard", type=int, default=ROWS_PER_SHARD)
    p.add_argument("--light", default=env_path("ATLAS_DATA", D))
    p.add_argument("--values", default=env_path("ATLAS_VALUES", D / "maps-1.4" / "today"))
    p.add_argument("--tiles", default=env_path("ATLAS_TILES", D / "tiles"))
    p.add_argument("--tile-maps", default=os.environ.get("ATLAS_TILE_MAPS"))
    p.add_argument("--gaia", default=env_path("ATLAS_GAIA", D / "gaia_source_all"))
    p.add_argument("--out", default=env_path("ATLAS_HF_OUT", D / "hf-dataset"))
    a = p.parse_args()
    Path(a.out).mkdir(parents=True, exist_ok=True)
    sender = Sender(a.upload) if a.upload else None
    if a.command == "card":
        out = Path(a.out) / "README.md"
        out.write_text(card_text(a.upload or REPO))
        step(f"{out} written")
        if sender:
            sender.send(out, "README.md")
            step("README.md sent")
    elif a.command == "light":
        run_light(a, sender)
    else:
        run_full(a, sender)


if __name__ == "__main__":
    main()
