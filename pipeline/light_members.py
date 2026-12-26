"""Today's atlas with the members of clusters and galaxies drawn where the 1.4 build draws them (smoke test 2026-12-26).

Light draws the 16.7 million stars of stars.parquet at their own parallaxes. A globular cluster's or a dwarf galaxy's
stars have parallaxes far too small to place them, so Light showed them as streaks along the line of sight, where
Measured and Full (build_layers.py) draw them at their object's distance. This writes a copy of today's stars with the
same members moved the same way: the members pass of build_layers.py (clusters.py's tests, the purity gate, Gaia's
list of the Clouds' members), then each member moved along its line of sight to the distance clusters.py gives it,
its absolute magnitude made again for that distance. Its parallax, its certainty and every other column stay: the
same rows, in the same order, so the counts Light shows and every row number (cards, names, objects) stay as they
were.

    ATLAS_STARS=../data/farstars/stars uv run light_members.py ../data/farstars-members [--workers 2]

Then, from pipeline/, with ATLAS_DATA=../data/farstars-members: ../viewer/export.py, ../viewer/star_types.py,
../viewer/cards.py --build and ../viewer/objects.py; and the structures (viewer/structures.py) against that folder.

Writes, in the folder named:
  stars/stars.parquet       today's rows; a member's x, y, z, distance_pc and abs_mag_v changed, and three new
                            columns: member (its object's name, as viewer/clusters.json has it; else null), member_near_pc, member_far_pc (its
                            object's distance and depth, the band its card shows)
  stars/summary.json        today's, with a members block: how many were moved, by kind and object
  stars/...                 today's other files, copied
  look/sources, names.json  today's (a link and a copy: names refer to rows, which do not change)
  work/                     the members pass's lookups (about 1 GB; delete when done)
"""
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

import build_layers as L
import clusters as S

TODAY_STARS = L.TODAY_STARS
TODAY_LOOK = Path(os.environ.get("ATLAS_LOOK") or TODAY_STARS.parent / "look")
BATCH = 500_000


def move(x, y, z, abs_mag, dist):
    """Stars moved along their lines of sight to these distances (pc): their x, y, z and their absolute magnitude made
    again for the new distance, as build_layers.moved() does for the trees."""
    d = np.sqrt(x.astype(np.float64) ** 2 + y.astype(np.float64) ** 2 + z.astype(np.float64) ** 2)
    f = dist / d
    return ((x * f).astype(np.float32), (y * f).astype(np.float32), (z * f).astype(np.float32),
            (abs_mag - 5 * np.log10(f)).astype(np.float32))


def _lookups(work):
    L.WORK = Path(work)                                   # database()'s scratch folder
    L.bias_and_cloud_lookups(Path(work) / "lookups")


def members(work, workers):
    """build_layers.py's members pass into work/lookups: the same tests, purity gate and placements as the trees."""
    lk_dir = work / "lookups"
    if not (lk_dir / "cloud_ids.npy").exists():
        # in a process of its own: DuckDB keeps what it used (some 4 GB) until its process ends
        L.step("lookups: the bias from all_source_astrometry, Gaia's list of Cloud members")
        with mp.get_context("spawn").Pool(1) as pool:
            pool.apply(_lookups, (str(work),))
    names = sorted(p.name for p in L.GAIA.glob("*.parquet"))
    summary = L.members_pass(work, names, workers)
    return summary, {k: np.load(lk_dir / f"{k}.npy", mmap_mode="r") for k in L.MEMBERS}


def write_stars(out, lk):
    table = S.load()
    names = np.array([v["name"] for v in S.viewer_list(table)], object)   # as the viewer names them (clusters.json)
    src = pq.ParquetFile(TODAY_STARS / "stars.parquet")
    schema = (src.schema_arrow.append(pa.field("member", pa.string())).append(pa.field("member_near_pc", pa.float64()))
              .append(pa.field("member_far_pc", pa.float64())))
    tmp = out / "stars.parquet.tmp"
    per = np.zeros(len(table["name"]), np.int64)
    measured = np.zeros(len(table["name"]), np.int64)
    rows = 0
    L.step(f"moving the members among today's {src.metadata.num_rows:,} stars")
    with pq.ParquetWriter(tmp, schema, compression="zstd") as w:
        for b in src.iter_batches(batch_size=BATCH, use_threads=False):
            sid = b.column("source_id")
            ids = np.where(sid.is_valid().to_numpy(zero_copy_only=False), sid.fill_null(0).to_numpy(zero_copy_only=False), -1)
            obj, dist, near, far = L.member_lookup(ids.astype(np.int64), lk)
            mm = obj >= 0
            cols = {n: b.column(n) for n in b.schema.names}
            name = np.full(len(ids), None, object)
            m_near, m_far = np.full(len(ids), np.nan), np.full(len(ids), np.nan)
            if mm.any():
                x, y, z, m = (cols[k].to_numpy(zero_copy_only=False).copy() for k in ("x", "y", "z", "abs_mag_v"))
                x[mm], y[mm], z[mm], m[mm] = move(x[mm], y[mm], z[mm], m[mm], dist[mm])
                d = cols["distance_pc"].to_numpy(zero_copy_only=False).copy()
                d[mm] = dist[mm]
                for k, v in (("x", x), ("y", y), ("z", z), ("abs_mag_v", m), ("distance_pc", d)):
                    cols[k] = pa.array(v, type=b.schema.field(k).type)
                name[mm] = names[obj[mm]]
                m_near[mm], m_far[mm] = near[mm], far[mm]
                np.add.at(per, obj[mm], 1)
                np.add.at(measured, obj[mm], cols["measured_placement"].to_numpy(zero_copy_only=False)[mm].astype(np.int64))
            # null, not NaN, where a star is no member: its card then says nothing
            cols["member"] = pa.array(name, pa.string())
            cols["member_near_pc"] = pa.array(np.where(mm, m_near, 0), pa.float64(), mask=~mm)
            cols["member_far_pc"] = pa.array(np.where(mm, m_far, 0), pa.float64(), mask=~mm)
            arrays = [cols[n] for n in schema.names]
            w.write_table(pa.Table.from_arrays(arrays, schema=schema))
            rows += len(ids)
    assert rows == src.metadata.num_rows
    tmp.rename(out / "stars.parquet")
    kinds = ("globular", "open", "galaxy")
    return dict(moved=int(per.sum()), moved_measured=int(measured.sum()),
                by_kind={k: int(per[table["kind"] == k].sum()) for k in kinds},
                objects={str(names[i]): int(per[i]) for i in np.argsort(per)[::-1] if per[i]})


def main():
    args = sys.argv[1:]
    workers = int(args.pop(args.index("--workers") + 1)) if "--workers" in args else L.WORKERS
    args = [a for a in args if a != "--workers"]
    if len(args) != 1:
        sys.exit(__doc__.split("\n\n")[2])
    root = Path(args[0]).resolve()
    for p in (TODAY_STARS.resolve(), TODAY_LOOK.resolve()):
        assert root != p and root not in p.parents and p not in root.parents, "write beside today's atlas, never into it"
    started = time.time()
    stars, look, work = root / "stars", root / "look", root / "work"
    for d in (stars, look, work):
        d.mkdir(parents=True, exist_ok=True)
    summary, lk = members(work, workers)
    moved = write_stars(stars, lk)
    for f in ("hipparcos_objects.parquet", "naked_eye_unmeasured.parquet", "checks.md"):
        shutil.copy2(TODAY_STARS / f, stars / f)
    s = json.loads((TODAY_STARS / "summary.json").read_text())
    s["members"] = dict(moved, objects_kept=summary["objects_kept"], objects_dropped=summary["objects_dropped"],
                        purity_min=summary["purity_min"])
    (stars / "summary.json").write_text(json.dumps(s, indent=1))
    if not (look / "sources").exists():
        (look / "sources").symlink_to((TODAY_LOOK / "sources").resolve())
    shutil.copy2(TODAY_LOOK / "names.json", look / "names.json")
    print(f"  {moved['moved']:,} members moved ({moved['moved_measured']:,} of them measured): {moved['by_kind']}; "
          f"{time.time() - started:.0f} s. Next: export.py, star_types.py, cards.py --build, objects.py with ATLAS_DATA={root}")


if __name__ == "__main__":
    main()
