"""Checks of the dataset export (hf_export.py), on a made-up atlas of two small trees.   uv run test_hf_export.py"""
import argparse
import json
import os
import pathlib
import shutil
import tempfile

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

TMP = pathlib.Path(tempfile.mkdtemp(prefix="hf-export-test-"))
CLUSTER = {"name": "Test Cluster", "kind": "globular", "u": [0.0, 0.0, 1.0], "cone": 1.0, "d": 5000.0, "near": 4800.0,
           "far": 5200.0}
(TMP / "clusters.json").write_text(json.dumps([CLUSTER]))
os.environ["ATLAS_CLUSTERS"] = str(TMP / "clusters.json")      # read by spawned workers too

import build_layers as L   # noqa: E402
import build_tiles as T   # noqa: E402
import hf_export as H   # noqa: E402

H.FREE_FLOOR = -(1 << 50)        # the files here are a few kilobytes: whatever the disk has free is enough
K, PAGE, FOLD = 64, 16, 16
rng = np.random.default_rng(14)
HIP = 32349


def made_up(n, first_id):
    """Stars round the Sun with ids rising from first_id in random steps (as Gaia ids are, in their own order)."""
    stars = np.zeros(n, T.STAR)
    for a in "xyz":
        stars[a] = (rng.normal(0, 1, n) * 400).astype(np.float32)
    stars["p"] = rng.integers(10000, 25000, n).astype(np.uint32) | (rng.integers(0, 256, n).astype(np.uint32) << 16)
    ids = first_id + np.cumsum(rng.integers(1, 1 << 40, n)).astype(np.uint64)
    return stars, ids


def write_tree(build, maps, tree, stars, ids, near, far, types, values, first_row):
    """A tree as build_layers.py writes one: index.bin, and per tile .bin (no map), .t and .c; .p beside, in maps."""
    tiles = T.sums(stars, T.build(stars, tile_stars=K, fold=FOLD), page_stars=PAGE)
    (build / tree).mkdir(parents=True)
    (maps / tree).mkdir(parents=True)
    order = []
    for t in tiles:
        r = t["rows"]
        order.append(r)
        (build / tree / f"{t['path']}.bin").write_bytes(stars[r].tobytes())
        (build / tree / f"{t['path']}.t").write_bytes(types[r].tobytes())
        card = L.short_card(ids[r], stars[r], near[r], far[r])
        (build / tree / f"{t['path']}.c").write_bytes(card.tobytes())
        (maps / tree / f"{t['path']}.p").write_bytes(values[r].astype("<u2").tobytes())
    (build / tree / "index.bin").write_bytes(T.pack_index(tiles, len(stars), PAGE, K, first_row=first_row))
    return np.concatenate(order)


def atlas():
    """Light (stars.parquet and its side files), a build of two trees, gaia_source_all in two files."""
    nv, ne = 300, 500
    v, vid = made_up(nv, 1 << 50)
    e, eid = made_up(ne, 1 << 51)
    vid[-1] = np.uint64(H.HIP_MARK | HIP)                       # a record drawn from Hipparcos
    d = lambda s: np.sqrt(s["x"].astype(np.float64) ** 2 + s["y"].astype(np.float64) ** 2 + s["z"].astype(np.float64) ** 2)
    vn, vf = d(v) * 0.95, d(v) * 1.06
    vf[5] = np.inf                                              # no far limit
    en, ef = d(e) * 0.7, d(e) * 1.5
    # members of the cluster, straight up: one inside its range, one nearer than its near end, one beyond its far end
    for k, dist in ((0, 5000.0), (1, 4700.0), (2, 5300.0)):
        e["x"][k], e["y"][k], e["z"][k] = 0.0, 0.0, dist
        en[k], ef[k] = CLUSTER["near"], CLUSTER["far"]
    types = rng.integers(0, 256, nv + ne).astype(np.uint8)
    values = np.full((nv + ne, 4), 65535, np.uint16)
    values[:, 0] = 0
    values[::3, 0] = (1 << 14) | 4800                           # GSP-Phot, -0.2 dex
    values[::4, 1:] = (2500, 2000, 3100)                        # 2.5 Gyr, 2.0 to 3.1
    D = TMP / "data"
    build, maps = D / "tiles" / "stars-0123456789abcdef", D / "maps" / "stars-0123456789abcdef"
    write_tree(build, maps, "v", v, vid, vn, vf, types[:nv], values[:nv], 0)
    write_tree(build, maps, "e", e, eid, en, ef, types[nv:], values[nv:], nv)
    (D / "tiles" / "tiles.json").write_text(json.dumps({"build": build.name, "trees": ["v", "e"]}))
    # gaia_source_all: every Gaia id of the build, and stars not on the map
    gid = np.concatenate([vid[:-1], eid, (1 << 52) + np.arange(5, dtype=np.uint64)]).astype(np.int64)
    g = dict(source_id=gid, ra=rng.random(len(gid)) * 360, dec=rng.random(len(gid)) * 180 - 90,
             phot_g_mean_mag=rng.random(len(gid)).astype(np.float32) * 10 + 8, bp_rp=rng.random(len(gid)).astype(np.float32))
    (D / "gaia").mkdir()
    half = len(gid) // 2
    for name, sl in (("b.parquet", slice(0, half)), ("a.parquet", slice(half, None))):
        pq.write_table(pa.table({k: a[sl] for k, a in g.items()}), D / "gaia" / name)
    # Light: four stars of v (one the Hipparcos record), one of e, one not in the build, and a member
    (D / "light" / "stars").mkdir(parents=True)
    (D / "light" / "look").mkdir()
    lt = dict(catalogue=["Hipparcos, new reduction", "Gaia DR4", "Gaia DR4", "Gaia DR4", "Gaia DR4", "Gaia DR4"],
              source_id=[None, int(vid[10]), int(vid[11]), int(eid[20]), 77, int(vid[12])],
              hip=[HIP, 1000, None, None, None, None], ra_used=[101.3, 1.0, 2.0, 3.0, 4.0, 5.0], dec_used=[-16.7, 1.0, 2.0, 3.0, 4.0, 5.0],
              phot_g_mean_mag=[None, 9.0, 9.5, 10.0, 11.0, 12.0], bp_rp=[None, 0.5, 0.6, 0.7, 0.8, 0.9],
              x=[1.0, 2.0, 3.0, 4.0, 5.0, 0.0], y=[0.0] * 6, z=[0.0, 0.0, 0.0, 0.0, 0.0, 5000.0],
              distance_pc=[1.0, 2.0, 3.0, 4.0, 5.0, 5000.0], distance_near_pc=[0.9, 1.9, 2.9, 3.0, 4.5, 4000.0],
              distance_far_pc=[1.1, 2.1, 3.1, 6.0, float("inf"), 6000.0], parallax_used=[1000.0, 500.0, 333.3, 250.0, 200.0, 0.1],
              parallax_allowed_error=[10.0, 5.0, 400.0, 30.0, 300.0, 0.5], allowed_relative_error=[0.01, 0.01, 1.2, 0.12, 1.5, 5.0],
              abs_mag_v=[1.45, 3.0, 4.0, 5.0, 6.0, 7.0], placement=["measured", "measured", "uncertain", "uncertain", "estimated", "uncertain"],
              measured_placement=[True, True, False, False, False, False], member=[None, None, None, None, None, "Test Cluster"],
              member_near_pc=[None, None, None, None, None, 4800.0], member_far_pc=[None, None, None, None, None, 5200.0])
    pq.write_table(pa.table(lt), D / "light" / "stars" / "stars.parquet")
    np.array([0, 2, 1, 3, 0, 2], np.uint8).tofile(D / "light" / "look" / "star-types.bin")
    (D / "light" / "look" / "names.json").write_text(json.dumps([
        {"label": "Sirius", "hip": HIP, "source": "IAU Catalog of Star Names"},
        {"label": "α CMa", "hip": HIP, "source": "Hipparcos Catalogue, Table 4 (Bayer and Flamsteed)"},
        {"label": "9 CMa", "hip": HIP, "source": "Hipparcos Catalogue, Table 4 (Bayer and Flamsteed)"},
        {"label": "R Dor", "hip": 1000, "source": "Hipparcos Catalogue, Table 5 (variable star names)"},
        {"label": "Nobody", "hip": None, "source": "IAU Catalog of Star Names"}], ensure_ascii=False))
    (D / "values").mkdir()
    pq.write_table(pa.table(dict(row=[1, 3], mh=[-0.25, 0.1], mh_from=["GSP-Spec", "GSP-Phot"], age=[4.5, None],
                                 age_lo=[4.0, None], age_hi=[5.0, None])), D / "values" / "card-values.parquet")
    a = argparse.Namespace(light=D / "light", values=D / "values", tiles=D / "tiles", tile_maps=D / "maps", gaia=D / "gaia",
                           out=TMP / "out", workers=1, rows_per_shard=200, shards=None, command="full")
    return a, dict(v=v, vid=vid, e=e, eid=eid, vn=vn, vf=vf, en=en, ef=ef, types=types, values=values, gaia=g)


def full_rows(a):
    H.run_full(a)
    files = sorted((a.out / "data" / "full").glob("*.parquet"))
    return files, [pq.read_table(f) for f in files]


def test_full(a, m):
    files, tables = full_rows(a)
    assert len(files) == 4 and all(f.name.endswith("-of-00004.parquet") for f in files), [f.name for f in files]
    t = pa.concat_tables(tables)
    assert t.num_rows == 800
    for x in tables:                                      # each shard sorted by id, the shards in order
        s = x["source_id"].drop_null().to_numpy()
        assert (np.diff(s) > 0).all()
    gaia_rows = t.filter(pc.equal(t["catalogue"], "Gaia DR4"))
    assert sorted(gaia_rows["source_id"].to_pylist()) == sorted(np.concatenate([m["vid"][:-1], m["eid"]]).astype(np.int64).tolist())
    rows = {r["source_id"]: r for r in t.to_pylist() if r["source_id"] is not None}
    g = m["gaia"]
    for k in (0, 50, 299 - 1):                            # stars of v
        r = rows[int(m["vid"][k])]
        assert r["layer"] == "Measured" and r["x"] == float(m["v"]["x"][k])
        j = int(np.flatnonzero(g["source_id"] == int(m["vid"][k]))[0])
        assert r["ra"] == g["ra"][j] and r["phot_g_mean_mag"] == float(g["phot_g_mean_mag"][j])
        dist = float(np.sqrt(np.float64(m["v"]["x"][k]) ** 2 + np.float64(m["v"]["y"][k]) ** 2 + np.float64(m["v"]["z"][k]) ** 2))
        assert abs(r["distance_pc"] / dist - 1) < 1e-6
        assert abs(r["distance_near_pc"] / m["vn"][k] - 1) < 1e-4 and abs(r["distance_far_pc"] / m["vf"][k] - 1) < 1e-4
        assert r["abs_mag_v"] == np.float32((int(m["v"]["p"][k]) & 0xFFFF) / 1000 - 15)
        assert r["star_type"] == H.TYPE_NAMES[m["types"][k] & 3]
    assert rows[int(m["vid"][5])]["distance_far_pc"] is None                     # no far limit
    assert rows[int(m["vid"][10])]["placement"] == "measured" and rows[int(m["vid"][10])]["hip"] == 1000
    assert rows[int(m["vid"][11])]["placement"] == "uncertain"                   # Light's placement for its stars of v
    assert rows[int(m["vid"][20])]["placement"] == "measured"
    assert rows[int(m["eid"][20])]["placement"] == "estimated"                   # in Light, but placed in e
    assert rows[int(m["eid"][30])]["layer"] == "Estimated"
    for k in (0, 1, 2):                                   # members, a clipped bound or not, take the cluster's range
        r = rows[int(m["eid"][k])]
        assert (r["placement"], r["object"]) == ("object", "Test Cluster"), (k, r)
        assert (r["distance_near_pc"], r["distance_far_pc"]) == (4800.0, 5200.0)
    assert sum(r["placement"] == "object" for r in rows.values()) == 3
    r = rows[int(m["eid"][0])]
    assert r["mh"] == np.float32(-0.2) and r["mh_from"] == "GSP-Phot" and r["age_gyr"] == np.float32(2.5)
    assert r["age_lo_gyr"] == np.float32(2.0) and r["age_hi_gyr"] == np.float32(3.1)
    assert rows[int(m["eid"][1])]["mh"] is None and rows[int(m["eid"][1])]["age_gyr"] is None
    hip = [r for r in t.to_pylist() if r["hip"] == HIP]
    assert len(hip) == 1 and hip[0]["catalogue"] == "Hipparcos, new reduction" and hip[0]["source_id"] is None
    assert hip[0]["ra"] == 101.3 and hip[0]["phot_g_mean_mag"] is None
    assert tables[-1]["hip"].to_pylist()[-1] == HIP                             # the Hipparcos record comes last
    stats = json.loads((a.out / "work" / "stars-0123456789abcdef" / "stats.json").read_text())
    assert stats["by_layer"]["Estimated"]["object"] == 3 and stats["hip_records"] == 1
    # a second run keeps what is on disk
    before = [f.stat().st_mtime_ns for f in files]
    H.run_full(a)
    assert before == [f.stat().st_mtime_ns for f in files]
    assert pq.ParquetFile(files[0]).schema_arrow == H.schema(light=False)


def test_light(a):
    H.run_light(a)
    t = pq.read_table(next((a.out / "data" / "light").glob("*.parquet")))
    r = t.to_pylist()
    assert [x["catalogue"] for x in r][:2] == ["Hipparcos, new reduction", "Gaia DR4"]
    assert (r[0]["proper_name"], r[0]["designations"], r[0]["hip"]) == ("Sirius", "α CMa, 9 CMa", HIP)
    assert r[1]["variable_name"] == "R Dor" and r[1]["proper_name"] is None
    assert abs(r[0]["distance_near_pc"] - 1000 / 1010) < 1e-6                  # measured: 1000 / (parallax + allowed error)
    assert r[2]["distance_far_pc"] is None and abs(r[2]["distance_near_pc"] - 1000 / 733.3) < 1e-4   # no far limit
    assert (r[3]["distance_near_pc"], r[3]["distance_far_pc"]) == (np.float32(1000 / 280), np.float32(1000 / 220))
    assert (r[4]["distance_near_pc"], r[4]["distance_far_pc"]) == (4.5, None)  # estimated: the catalogue's bounds
    assert (r[5]["placement"], r[5]["object"], r[5]["distance_near_pc"]) == ("object", "Test Cluster", 4800.0)
    assert (r[1]["mh"], r[1]["mh_from"], r[1]["age_gyr"]) == (np.float32(-0.25), "GSP-Spec", 4.5)
    assert r[3]["age_gyr"] is None and r[0]["mh"] is None
    assert [x["star_type"] for x in r] == ["main sequence", "giant", "subgiant", "white dwarf", "main sequence", "giant"]


def test_card():
    text = H.card_text("someone/stars")
    assert "{TITLE}" not in text and "{REPO}" not in text and "someone/stars" in text
    assert text.startswith("---\nlicense: cc-by-nc-4.0\n")
    assert "·" not in text and "TODO" not in text


def test_galaxy_members():
    """The Large Cloud's members where clusters.place draws them, a thick disc and a round halo reaching far past its
    range, each with the bound it passed clipped as its short card has it: objects_of names the Cloud for all."""
    import clusters as C
    import recipe as R
    t = C.load()
    s = list(t["name"]).index("Large Magellanic Cloud")
    n, rng_ = 20000, np.random.default_rng(3)
    u0 = t["u"][s]
    e1 = np.cross(u0, [0.0, 0.0, 1.0])
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(u0, e1)
    r, phi = np.radians(t["cone_deg"][s]) * 0.999 * np.sqrt(rng_.random(n)), 2 * np.pi * rng_.random(n)
    u = np.cos(r)[:, None] * u0 + np.sin(r)[:, None] * (np.cos(phi)[:, None] * e1 + np.sin(phi)[:, None] * e2)
    ids = np.arange(1, n + 1, dtype=np.uint64) * np.uint64(2 ** 35 + 13)
    dist, near, far = C.place(t, ids, np.full(n, s), u)
    pos = (dist[:, None] * (u @ R.A_G.T)).astype(np.float32)
    near_open, far_open = dist < near, dist > far
    assert near_open.sum() > 100 and far_open.sum() > 100, "the halo reaches past both ends"
    card_near = np.where(near_open, dist, near).astype(np.float32).astype(np.float64)
    card_far = np.where(far_open, dist, far).astype(np.float32).astype(np.float64)
    cl = H.load_clusters(C.VIEWER)
    got = H.objects_of(*pos.T.astype(np.float64), card_near, card_far, cl, near_open, far_open)
    assert (got == cl["names"].index("Large Magellanic Cloud")).all(), np.unique(got)


if __name__ == "__main__":
    try:
        a, m = atlas()
        test_full(a, m)
        test_light(a)
        test_card()
        test_galaxy_members()
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
    print("hf_export: all checks passed")
