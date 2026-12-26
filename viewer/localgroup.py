"""The Milky Way's neighbours, as structures (smoke test 2026-12-26): its satellite galaxies, Andromeda, Triangulum and
Andromeda's two bright companions, each a rough shape at its real place, size and angle.

Run from pipeline/:  uv run ../viewer/localgroup.py [members.json]    (writes viewer/localgroup.json, bundled by Vite)

Where each comes from:
  - McConnachie 2012 (AJ 144, 4; VizieR J/AJ/144/4), the catalogue of the Local Group: every galaxy of its Milky Way
    subgroup that has a half-light radius (Canis Major, which may be no galaxy at all, and Bootes III, which has none,
    are left out), and Andromeda, M32, NGC 205 (M110) and Triangulum. Position, distance, half-light radius along the
    major axis, ellipticity, position angle, absolute V magnitude, stellar mass, type.
  - pipeline/clusters.py's GALAXIES: for a galaxy whose stars the atlas moves to its distance, its centre and distance
    from there, so the shape sits on its stars; and the four found since 2012 (Crater II, Antlia II, Reticulum II,
    Tucana II), drawn round: their half-light radius from there, no shape.
  - DISCS below, for the five galaxies drawn as discs or blobs, which the catalogue gives no half-light radius for or
    whose half-light radius says little about how they look.

A dwarf is an ellipsoid: on the sky its half-light ellipse (semi-major axis the half-light radius, at its position
angle; semi-minor that times 1 - ellipticity), and along the line of sight as deep as it is wide. A disc is a flat
ellipsoid: radius R across its line of nodes on the sky, tilted by its inclination about that line, the near side as
given, THICK thick. Axes are in Sun-centred galactic parsecs, the atlas's frame.
"""
import json
import pathlib
import sys
import urllib.request

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pipeline"))
import clusters  # noqa: E402
import recipe  # noqa: E402

OUT = ROOT / "viewer" / "localgroup.json"
VIZIER = ["https://vizier.cfa.harvard.edu", "https://vizier.cds.unistra.fr"]
SOURCE = "McConnachie 2012 (AJ 144, 4)"

# The catalogue's names, as the atlas calls them (pipeline/clusters.py's where it has them)
NAMES = {
    "Sagittarius dSph": "Sagittarius Dwarf", "Segue (I)": "Segue 1", "Segue II": "Segue 2", "Bootes (I)": "Bootes I",
    "LMC": "Large Magellanic Cloud", "SMC": "Small Magellanic Cloud", "Draco": "Draco Dwarf", "Ursa Minor": "Ursa Minor Dwarf",
    "Sculptor": "Sculptor Dwarf", "Sextans (I)": "Sextans Dwarf", "Ursa Major (I)": "Ursa Major I", "Carina": "Carina Dwarf",
    "Hercules": "Hercules Dwarf", "Fornax": "Fornax Dwarf", "Canes Venatici (I)": "Canes Venatici I",
    "Andromeda": "Andromeda Galaxy", "Triangulum": "Triangulum Galaxy", "NGC 205": "M110",
}
ALSO = {"Andromeda Galaxy": "M31", "Triangulum Galaxy": "M33", "M110": "NGC 205", "M32": "NGC 221",
        "Large Magellanic Cloud": "LMC", "Small Magellanic Cloud": "SMC", "Sagittarius Dwarf": "Sgr dSph"}
SKIP = {"The Galaxy", "Canis Major", "Bootes III"}
OTHERS = {"Andromeda", "M32", "NGC 205", "Triangulum"}
TYPES = {"dSph": "Dwarf spheroidal galaxy", "dSph?": "Dwarf spheroidal galaxy", "Irr": "Irregular galaxy",
         "dIrr": "Dwarf irregular galaxy", "Sb": "Spiral galaxy", "Sc": "Spiral galaxy", "cE": "Compact elliptical galaxy",
         "dE/dSph": "Dwarf elliptical galaxy"}
FAMOUS = {"Large Magellanic Cloud", "Small Magellanic Cloud", "Andromeda Galaxy", "Triangulum Galaxy", "Sagittarius Dwarf"}

# The galaxies whose stars the 1.4 build draws at their distance (its members.json, 2026-12-26: purity 0.8 or more, and
# the Clouds); a build's members.json as the argument says it again
PLACED = {"Large Magellanic Cloud", "Small Magellanic Cloud", "Sagittarius Dwarf", "Fornax Dwarf", "Sculptor Dwarf",
          "Carina Dwarf", "Draco Dwarf", "Ursa Minor Dwarf", "Leo I", "Leo II"}

# Discs and blobs: radius (kpc), inclination and position angle of the line of nodes (degrees, east of north), near side
# +1 when the side past the line of nodes at PA + 90 is the far one; for the SMC an ellipsoid of three semi-axes instead
THICK = 600.0
DISCS = {
    # van der Marel & Cioni 2001 (AJ 122, 1807): inclination 34.7, line of nodes 122.5, the north-east side nearer.
    # RC3's 25th-magnitude radius, 323 arcminutes
    "Large Magellanic Cloud": dict(r_arcmin=323.0, inc=34.7, pa=122.5, near=1,
                                   ref="van der Marel & Cioni 2001 (AJ 122, 1807), tilt and angle; RC3, size"),
    # drawn out along the line of sight, its north-east nearer: Scowcroft et al. 2016 (ApJ 816, 49), from its Cepheids
    "Small Magellanic Cloud": dict(axes_kpc=(2.5, 1.5, 6.0), pa=45.0,
                                   ref="Scowcroft et al. 2016 (ApJ 816, 49), its depth along the line of sight"),
    # RC3's 25th-magnitude radius (95 arcminutes), Corbelli et al. 2010 (A&A 511, A89): inclination 77, angle 38,
    # the north-west side nearer
    "Andromeda Galaxy": dict(r_arcmin=95.3, inc=77.0, pa=38.0, near=1,
                             ref="Corbelli et al. 2010 (A&A 511, A89), tilt and angle; RC3, size"),
    # RC3 (35 arcminutes), Corbelli & Schneider 1997 (ApJ 479, 244): inclination 56, angle 23
    "Triangulum Galaxy": dict(r_arcmin=35.4, inc=56.0, pa=23.0, near=1,
                              ref="Corbelli & Schneider 1997 (ApJ 479, 244), tilt and angle; RC3, size"),
}


def fetch_catalogue():
    q = "-source=J/AJ/144/4&-out.max=unlimited&-out=SubG,Name,MType,RAJ2000,DEJ2000,D,R1,PA,Ell,VMag,Mass"
    for host in VIZIER:
        try:
            t = urllib.request.urlopen(f"{host}/viz-bin/asu-tsv?{q}", timeout=120).read().decode()
            if t.lstrip().startswith("#"):
                rows = [ln.split("\t") for ln in t.splitlines() if ln and not ln.startswith("#")]
                head = [h.strip() for h in rows[0]]
                return [dict(zip(head, [c.strip() for c in r])) for r in rows[3:] if len(r) == len(head)]
        except Exception as e:  # noqa: BLE001
            print("  ", host, e)
    raise SystemExit("VizieR unreachable for J/AJ/144/4")


def num(s):
    try:
        return float(s)
    except ValueError:
        return None


def sexagesimal(s, hours):
    """'05 23 34.5' or '-69 45 22' in degrees."""
    neg = s.strip().startswith("-")
    a, b, c = (abs(float(x)) for x in s.split())
    v = (a + b / 60 + c / 3600) * (15 if hours else 1)
    return -v if neg else v


def sky_basis(ra, dec):
    """At this place on the sky: the line of sight, north and east, as galactic unit vectors."""
    a, d = np.radians(ra), np.radians(dec)
    n = np.array([np.cos(d) * np.cos(a), np.cos(d) * np.sin(a), np.sin(d)])
    north = np.array([-np.sin(d) * np.cos(a), -np.sin(d) * np.sin(a), np.cos(d)])
    east = np.array([-np.sin(a), np.cos(a), 0.0])
    return (recipe.A_G @ v for v in (n, north, east))


def axes_of(ra, dec, d_pc, g, disc):
    los, north, east = sky_basis(ra, dec)
    if disc and "axes_kpc" in disc:
        t = np.radians(disc["pa"])
        m, p = np.cos(t) * north + np.sin(t) * east, -np.sin(t) * north + np.cos(t) * east
        a, b, c = (1000 * x for x in disc["axes_kpc"])
        return [m * a, p * b, los * c], max(a, b)
    if disc:
        t, i = np.radians(disc["pa"]), np.radians(disc["inc"])
        m, p = np.cos(t) * north + np.sin(t) * east, -np.sin(t) * north + np.cos(t) * east
        r = disc["r_kpc"] * 1000 if "r_kpc" in disc else d_pc * np.radians(disc["r_arcmin"] / 60)
        second = np.cos(i) * p + disc["near"] * np.sin(i) * los      # the side at PA + 90 tilted away (near = 1)
        normal = np.cross(m, second)
        return [m * r, second * r, normal * THICK / 2], r
    rh = d_pc * np.radians(g["rh"] / 60)
    t = np.radians(g["pa"] or 0.0)
    m, p = np.cos(t) * north + np.sin(t) * east, -np.sin(t) * north + np.cos(t) * east
    b = rh * (1 - (g["ell"] or 0.0))
    return [m * rh, p * b, los * b], rh


def main():
    ours = {g[0]: g for g in clusters.GALAXIES}      # name, ra, dec, dist_kpc, dist_rel, rh_arcmin, ...
    table = clusters.load()
    placed = PLACED
    members = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None   # a build's members.json: which galaxies kept
    if members:
        gal = json.loads(members.read_text()).get("galaxies", {})
        placed = {n for n, v in gal.items() if v["purity"] >= clusters.PURITY_MIN or n in ("Large Magellanic Cloud", "Small Magellanic Cloud")}
    out = []
    for r in fetch_catalogue():
        if r["Name"] in SKIP or not (r["SubG"] == "MW" or r["Name"] in OTHERS):
            continue
        name = NAMES.get(r["Name"], r["Name"])
        g = dict(rh=num(r["R1"]), pa=num(r["PA"]), ell=num(r["Ell"]))
        disc = DISCS.get(name)
        if g["rh"] is None and not disc:
            continue
        ra, dec, d_pc = sexagesimal(r["RAJ2000"], True), sexagesimal(r["DEJ2000"], False), num(r["D"]) * 1000
        if name in ours:                                       # on its stars, as the atlas draws them
            ra, dec, d_pc = ours[name][1], ours[name][2], ours[name][3] * 1000
        out.append(dict(name=name, mtype=r["MType"], ra=ra, dec=dec, d=d_pc, g=g, disc=disc, mv=num(r["VMag"]),
                        mass=num(r["Mass"]), ref=SOURCE + (f"; {disc['ref']}" if disc else "")))
    have = {o["name"] for o in out}
    for name, ra, dec, dkpc, _, rh, *_ in clusters.GALAXIES:
        if name not in have and rh:
            out.append(dict(name=name, mtype="dSph", ra=ra, dec=dec, d=dkpc * 1000, g=dict(rh=rh, pa=None, ell=None), disc=None,
                            mv=None, mass=None, ref="pipeline/clusters.py (discovery papers since 2015), round: no shape given"))
    gals = []
    for o in sorted(out, key=lambda o: o["d"]):
        c = recipe.placement(o["ra"], o["dec"], o["d"])
        axes, size = axes_of(o["ra"], o["dec"], o["d"], o["g"], o["disc"])
        gals.append(dict(
            name=o["name"], also=ALSO.get(o["name"], ""), type=TYPES.get(o["mtype"], "Galaxy"),
            c=[round(float(v), 1) for v in c], axes=[[round(float(v), 1) for v in a] for a in axes],
            d=round(o["d"]), size=round(float(size)), disc=bool(o["disc"]) and "axes_kpc" not in o["disc"],
            rh=round(float(o["d"] * np.radians(o["g"]["rh"] / 60))) if o["g"]["rh"] else None,
            mv=o["mv"], mass=o["mass"], famous=o["name"] in FAMOUS, placed=o["name"] in placed, ref=o["ref"]))
    OUT.write_text(json.dumps(dict(source=SOURCE, galaxies=gals), ensure_ascii=False, separators=(",", ":")))
    print(f"{OUT.name}: {len(gals)} galaxies, {sum(g['placed'] for g in gals)} with their stars placed; "
          f"farthest {gals[-1]['name']} at {gals[-1]['d']:,} pc")
    unused = set(table["name"][table["kind"] == "galaxy"]) - {g["name"] for g in gals}
    if unused:
        print("  in clusters.py, not drawn:", ", ".join(sorted(unused)))


if __name__ == "__main__":
    main()
