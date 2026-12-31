"""clusters.py: who is a member of a cluster or galaxy, and where a member is drawn (#99 far stars). No data needed:
the table in the repository and made-up stars."""
import numpy as np

import clusters as C
import recipe as R

t = C.load()
name = list(t["name"])
m13 = name.index("NGC 6205 M 13")
lmc = name.index("Large Magellanic Cloud")
leo = name.index("Leo I")
kinds = {k: int((t["kind"] == k).sum()) for k in ("globular", "open", "galaxy")}
assert kinds["globular"] > 150 and kinds["open"] > 1500 and kinds["galaxy"] == len(C.GALAXIES), kinds
assert (t["dist_pc"] * (1 + np.maximum(t["range_rel"], t["band_rel"])) < 270000).all() and (t["dist_pc"] + 5 * t["depth_pc"] < 270000).all(), "past the reach"


def star(s, dplx=0.0, dpm=0.0, err=0.01, pm_err=0.05, cloud=0, off=0.0):
    """A star at object s's place (off: in cone radii, to the north), with its parallax and proper motion off by these."""
    ra, dec = t["ra"][s], t["dec"][s] + off * t["cone_deg"][s]
    plx = 1000 / t["dist_pc"][s] + dplx
    return dict(ra=np.array([ra]), dec=np.array([dec]), corrected=np.array([plx]), allowed=R.allowed_error(np.array([err]), np.array([""]), np.array([1.0], np.float32)),
                pmra=np.array([t["pmra"][s] + dpm]), pmdec=np.array([t["pmdec"][s]]), pmra_err=np.array([pm_err]),
                pmdec_err=np.array([pm_err]), cloud=np.array([cloud], np.int8))


def who(s):
    return int(C.members(t, **s)[0])


# a star of M13 that agrees with it is its member; off in proper motion, in parallax or outside the cone, it is not
assert who(star(m13)) == m13
assert who(star(m13, dpm=3.0)) == -1
assert who(star(m13, dplx=0.2)) == -1
assert who(star(m13, off=1.2)) == -1
assert who(star(m13, pm_err=2.0)) == -1, "a proper motion too unsure to tell"
# Gaia's list makes a star a member of its Cloud whatever its astrometry; without it, agreeing astrometry does
assert who(star(lmc, dpm=9.0, cloud=1)) == lmc
assert who(star(lmc, pm_err=0.3, err=0.3)) == lmc
assert who(star(lmc, dpm=5.0, pm_err=0.3, err=0.3)) == -1
# an open cluster asks the star's own parallax to place it near the cluster
oc = int(np.flatnonzero(t["kind"] == "open")[0])
plx0 = 1000 / t["dist_pc"][oc]
assert who(star(oc, err=0.05 * plx0)) == oc
assert who(star(oc, err=0.5 * plx0)) == -1

# purity: stars that pass in the cone, and in the annulus of 1.5 to 2.5 cone radii scaled to the cone's area
ring = [star(m13, off=0.1 * i) for i in range(10)] + [star(m13, off=2.0) for _ in range(4)]
cat = {k: np.concatenate([r[k] for r in ring]) for k in ring[0]}
counts = (np.zeros(len(t["ra"])), np.zeros(len(t["ra"])))
got = C.members(t, **cat, counts=counts)
assert (got[:10] == m13).all() and (got[10:] == -1).all() and counts[0][m13] == 10 and counts[1][m13] == 1, counts[1][m13]
# a large object's field is a control cone away from it
c = C.control_centre(t, lmc)
assert np.degrees(np.arccos(c @ t["u"][lmc])) > 2.2 * t["cone_deg"][lmc]

# where members are drawn: at the object's distance with its depth, the same each time, with the object's range
ids = np.arange(1, 200001, dtype=np.uint64) * np.uint64(2 ** 35 + 7)
z = C._normal(ids)
assert abs(z.mean()) < 0.01 and abs(z.std() - 1) < 0.01 and (C._normal(ids[:5]) == z[:5]).all()
dist, near, far = C.place(t, ids, np.full(len(ids), leo))
d0 = t["dist_pc"][leo]
assert abs(np.median(dist) / d0 - 1) < 0.001 and (near == near[0]).all() and near[0] < d0 < far[0]
assert dist.max() < 270000, "Leo I's members within the atlas's reach"
dist, near, far = C.place(t, ids[:1000], np.full(1000, m13))
assert np.abs(dist - t["dist_pc"][m13]).max() < 10 * t["depth_pc"][m13]

# a galaxy's members are drawn inside the shape the viewer draws for it (viewer/localgroup.json). Sagittarius' cone
# (2 degrees, 925 pc) is narrower than its depth: drawn at its distance plus a normal offset of 1,500 pc, its members
# made a bar through its outline pointing at the Sun (owner, 2026-12-27)
def in_cone(s, n, seed):
    """n directions (ICRS unit vectors) spread evenly over object s's cone."""
    rng = np.random.default_rng(seed)
    u0 = t["u"][s]
    e1 = np.cross(u0, [0.0, 0.0, 1.0])
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(u0, e1)
    r, phi = np.radians(t["cone_deg"][s]) * np.sqrt(rng.random(n)), 2 * np.pi * rng.random(n)
    return np.cos(r)[:, None] * u0 + np.sin(r)[:, None] * (np.cos(phi)[:, None] * e1 + np.sin(phi)[:, None] * e2)


def drawn(s, n=20000, seed=1):
    """Members of s placed over its cone: their distances, the band, and how far out each is in shapes (1: on the
    drawn shape's surface) and in outlines on the sky."""
    u = in_cone(s, n, seed)
    ids = np.arange(1, n + 1, dtype=np.uint64) * np.uint64(2 ** 35 + 11)
    dist, near, far = C.place(t, ids, np.full(n, s), u)
    again = C.place(t, ids, np.full(n, s), u)[0]
    assert (dist == again).all(), "the same place each time"
    ug = u @ R.A_G.T
    b, c = t["shape_b"][s], t["shape_c"][s]
    m = np.linalg.norm((dist[:, None] * ug - c) @ b.T, axis=1)
    bu, bc = ug @ b.T, b @ c
    q = np.sqrt(np.maximum((bc ** 2).sum() - (bu @ bc) ** 2 / (bu ** 2).sum(1), 0))
    return dist, near, far, m, q


sgr, fornax, smc = name.index("Sagittarius Dwarf"), name.index("Fornax Dwarf"), name.index("Small Magellanic Cloud")
# (in_cone spreads them evenly; real members gather to the middle, so here most lie past the outline)
for s in (sgr, lmc, smc, fornax, leo):
    assert np.isfinite(t["shape_b"][s]).all(), f"{name[s]}: no shape from viewer/localgroup.json"
    dist, near, far, m, q = drawn(s)
    inner = q <= C.SHAPE_FULL
    assert m[inner].max() <= 1 + 1e-6, f"{name[s]}: a member within the outline drawn outside the shape"
    assert m[q <= 1].max() <= 1 / C.SHAPE_FULL + 1e-6, f"{name[s]}: near the rim, past the shape grown to reach it"
    assert (near == near[0]).all() and abs(near[0] / t["dist_pc"][s] - (1 - t["band_rel"][s])) < 1e-12
dist, near, far, m, q = drawn(sgr)
d0 = t["dist_pc"][sgr]
assert (q < 1).all(), "Sagittarius' cone lies within its outline"
# its core, cut round on the sky, is a ball: as deep as it is wide, and shallow at the rim. On the chords of the whole
# shape it was a can 3,100 pc deep, a square from the side (owner, 2026-12-29)
r = t["core_r"][sgr]
assert abs(r - 925) < 2 and np.abs(dist - d0).max() < r + 5
rim = np.linalg.norm(dist[:, None] * (in_cone(sgr, 20000, 1) @ R.A_G.T) - t["shape_c"][sgr], axis=1)
assert rim.max() < r * 1.005, "every member inside the ball"
off = np.degrees(np.arccos(np.clip(in_cone(sgr, 20000, 1) @ t["u"][sgr], -1, 1)))
assert np.abs(dist - d0)[off > 1.95].max() < 0.35 * r, "shallow at the rim, not cut off square"
assert [str(name[i]) for i in np.flatnonzero(np.isfinite(t["core_r"]))] == ["Sagittarius Dwarf"], "no other galaxy changes"
assert ((dist >= near) & (dist <= far)).all()
old = np.clip(d0 + t["depth_pc"][sgr] * C._normal(np.arange(1, 20001, dtype=np.uint64)), 0.5 * d0, 1.5 * d0)
assert np.abs(old - d0).max() > 4000, "the bar it was"
# the SMC is deeper than wide: its halo is not drawn out along the line of sight with it
dist, near, far, m, q = drawn(smc)
assert np.abs(dist - t["dist_pc"][smc]).max() < 15000
# the Large Cloud is a thick disc, about 1:3 (Subramanian & Subramaniam 2009: its red clump 3.4 kpc deep), not a
# tenth: seen edge on it was a sliver (owner, 2026-12-28)
axes = np.linalg.norm(t["shape_b"][lmc], axis=1) ** -1
assert abs(axes.min() - 1500) < 1 and abs(axes.max() - t["halo_r"][lmc]) < 1 and 0.3 < axes.min() / axes.max() < 0.35
assert np.isnan(t["halo_r"][[sgr, smc, fornax, leo]]).all(), "only a disc's halo turns round"
# past its outline its halo is round: as far from its plane as across it, where a flat halo stays near the plane
dist, near, far, m, q = drawn(lmc, 40000)
ug = in_cone(lmc, 40000, 1) @ R.A_G.T
p = dist[:, None] * ug - t["shape_c"][lmc]
normal = t["shape_b"][lmc][np.argmax(np.linalg.norm(t["shape_b"][lmc], axis=1))]
normal /= np.linalg.norm(normal)
up = np.abs(p @ normal)
across = np.linalg.norm(p - np.outer(p @ normal, normal), axis=1)
halo = q > 2
assert halo.sum() > 1000 and np.median(up[halo]) > 0.3 * np.median(across[halo]), "a round halo"
flat = C.galaxy_depth(t["shape_c"][lmc], t["shape_b"][lmc], ug, np.arange(1, 40001, dtype=np.uint64) * np.uint64(2 ** 35 + 11))
up_flat = np.abs((flat[:, None] * ug - t["shape_c"][lmc]) @ normal)
assert np.median(up_flat[halo]) < 0.5 * np.median(up[halo]), "the flat halo it was"
# no seam at the rim: a line of sight just inside the outline and one just outside put a member at nearly one place
rim = np.flatnonzero((q > 0.995) & (q < 1.0))[:200]
out = ug[rim] + 0.0004 * (ug[rim] - t["shape_c"][lmc] / np.linalg.norm(t["shape_c"][lmc]))
out /= np.linalg.norm(out, axis=1)[:, None]
one = np.arange(1, len(rim) + 1, dtype=np.uint64)
d_in = C.galaxy_depth(t["shape_c"][lmc], t["shape_b"][lmc], ug[rim], one, t["halo_r"][lmc])
d_out = C.galaxy_depth(t["shape_c"][lmc], t["shape_b"][lmc], out, one, t["halo_r"][lmc])
assert np.abs(d_out - d_in).max() < 300, np.abs(d_out - d_in).max()

# NGC 3109 (outline only): tilted so its outline on the sky is RC3's axis ratio (log R25 0.71), not 0.218
import json
g = next(g for g in json.loads(C.SHAPES.read_text())["galaxies"] if g["name"] == "NGC 3109")
a, u0 = np.array(g["axes"]), np.array(g["c"]) / np.linalg.norm(g["c"])
sky = a - np.outer(a @ u0, u0)
lo, hi = np.linalg.eigvalsh(sky.T @ sky)[-2:]
assert abs(np.sqrt(lo / hi) - 10 ** -0.71) < 0.002, np.sqrt(lo / hi)

# a cluster's members are drawn as before, a ball at its distance, whether or not their directions are given
u = in_cone(m13, 1000, 2)
assert (C.place(t, ids[:1000], np.full(1000, m13), u)[0] == C.place(t, ids[:1000], np.full(1000, m13))[0]).all()

# the viewer's list: galactic unit vectors, the direction recipe.placement gives
v = C.viewer_list(t)
u = R.placement(t["ra"][m13], t["dec"][m13], 1.0)
assert np.allclose(v[m13]["u"], u, atol=1e-6) and v[m13]["near"] < v[m13]["d"] < v[m13]["far"]
print("clusters: ok")
