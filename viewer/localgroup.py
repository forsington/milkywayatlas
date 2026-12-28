"""The Milky Way's neighbours, as structures (smoke test 2026-12-26): its satellite galaxies, Andromeda and its
satellites, and Triangulum, each a rough shape at its real place, size and angle.

Run from pipeline/:  uv run ../viewer/localgroup.py [members.json]    (writes viewer/localgroup.json, bundled by Vite)

Where each comes from:
  - McConnachie 2012 (AJ 144, 4; VizieR J/AJ/144/4), the catalogue of the Local Group: every galaxy of its Milky Way
    subgroup that has a half-light radius (Canis Major, which may be no galaxy at all, and Bootes III, which has none,
    are left out), and every galaxy of its Andromeda subgroup: Andromeda, its satellites (M32, NGC 205, NGC 147,
    NGC 185, IC 10, LGS 3 and the Andromedas it lists up to XXIX; XXX was found later), Andromeda XVIII and XXVIII,
    which it files with the rest of the Local Group but which lie round Andromeda, and Triangulum. Then the galaxies it
    files with neither subgroup (owner, 2026-12-27: the Local Group view showed two clumps only), down to the end of the
    loose NGC 3109 group: see THE CUT. Position, distance, half-light radius along the major axis, ellipticity,
    position angle, absolute V magnitude, stellar mass, type.
  - pipeline/clusters.py's GALAXIES: for a galaxy whose stars the atlas moves to its distance, its centre and distance
    from there, so the shape sits on its stars; and the four found since 2012 (Crater II, Antlia II, Reticulum II,
    Tucana II), drawn round: their half-light radius from there, no shape.
  - DISCS below, for the five galaxies drawn as discs or blobs, which the catalogue gives no half-light radius for or
    whose half-light radius says little about how they look.

THE CUT. The catalogue flags each galaxy a member of the Local Group (L) or a nearby galaxy outside it (N); a member
lies within the zero-velocity surface round the Local Group's barycentre, about 1.06 Mpc out, inside which galaxies
fall towards each other rather than move off with the expansion. All twelve of its members in neither subgroup are
drawn: IC 1613, Phoenix, NGC 6822, Cetus, Pegasus dIrr, Leo T, WLM, Leo A, Aquarius, Tucana, Sagittarius dIrr and
UGC 4879, with host LG (they orbit the group as a whole, neither the Milky Way nor Andromeda). Of the nearby ones, the
four of the loose NGC 3109 group are drawn too (NGC 3109, Antlia, Sextans A and B), host N3109: the catalogue lists
them next, just past the boundary, and at 1.30 to 1.43 Mpc from the Sun they lie within the camera's reach (5 million
light-years, 1.53 Mpc; main.ts MAX_FROM_SUN). The next nearby galaxy, HIZSS 3 at 1.68 Mpc, has no size in the
catalogue, and past it, from 1.9 Mpc out, begin the NGC 55 and Sculptor group and other groups beyond the Local Group:
they are left out, as is Leo P (1.6 Mpc, found in 2013, after the catalogue).

A dwarf is an ellipsoid: on the sky its half-light ellipse (semi-major axis the half-light radius, at its position
angle; semi-minor that times 1 - ellipticity), and along the line of sight the middle of the two, their geometric mean
(nothing measures a dwarf's depth; the owner asked for 3D shapes, smoke test 2026-12-26). A disc is a thick one: radius
R across its line of nodes on the sky, tilted by its inclination about that line, the near side as given, and
DISC_H times R either side of its plane, or the half-thickness measured for it (h_kpc); tilted by its measured
inclination, or by the one its axis ratio on the sky gives (ratio). A disc with a measured bulge has it too, a
smaller, rounder ellipsoid in the same plane. Axes are in Sun-centred galactic parsecs, the atlas's frame.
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
    "LGS 3 (Local Group Suspect 3)": "LGS 3",
    "Phoenix": "Phoenix Dwarf", "Cetus": "Cetus Dwarf", "Pegasus dIrr": "Pegasus Dwarf Irregular",
    "WLM (Wolf-Lundmark-Melotte)": "WLM", "Aquarius": "Aquarius Dwarf", "Tucana": "Tucana Dwarf",
    "Sagittarius dIrr": "Sagittarius Dwarf Irregular", "Antlia": "Antlia Dwarf",
}
ALSO = {"Andromeda Galaxy": "M31", "Triangulum Galaxy": "M33", "M110": "NGC 205", "M32": "NGC 221",
        "Large Magellanic Cloud": "LMC", "Small Magellanic Cloud": "SMC", "Sagittarius Dwarf": "Sgr dSph",
        "LGS 3": "Pisces Dwarf", "NGC 147": "Caldwell 17", "NGC 185": "Caldwell 18", "IC 1613": "Caldwell 51",
        "NGC 6822": "Barnard's Galaxy", "Pegasus Dwarf Irregular": "DDO 216", "WLM": "Wolf-Lundmark-Melotte",
        "Leo A": "DDO 69", "Aquarius Dwarf": "DDO 210", "Sagittarius Dwarf Irregular": "SagDIG", "UGC 4879": "VV 124",
        "Sextans A": "DDO 75", "Sextans B": "DDO 70"}
SKIP = {"The Galaxy", "Canis Major", "Bootes III"}
# Andromeda's satellites the catalogue files under the rest of the Local Group: Andromeda XVIII, behind Andromeda,
# and XXVIII, far from it on the sky
OTHERS = {"Andromeda XVIII", "Andromeda XXVIII"}
# the loose NGC 3109 group, the nearest galaxies past the Local Group's boundary (see THE CUT)
N3109 = {"NGC 3109", "Antlia", "Sextans A", "Sextans B"}
TYPES = {"dSph": "Dwarf spheroidal galaxy", "dSph?": "Dwarf spheroidal galaxy", "Irr": "Irregular galaxy",
         "dIrr": "Dwarf irregular galaxy", "Sb": "Spiral galaxy", "Sc": "Spiral galaxy", "cE": "Compact elliptical galaxy",
         "dE/dSph": "Dwarf elliptical galaxy", "dIrr/dSph": "Dwarf irregular galaxy"}
FAMOUS = {"Large Magellanic Cloud", "Small Magellanic Cloud", "Andromeda Galaxy", "Triangulum Galaxy", "Sagittarius Dwarf"}

# The galaxies whose stars the 1.4 build draws at their distance (its members.json, 2026-12-26: purity 0.8 or more, and
# the Clouds); a build's members.json as the argument says it again
PLACED = {"Large Magellanic Cloud", "Small Magellanic Cloud", "Sagittarius Dwarf", "Fornax Dwarf", "Sculptor Dwarf",
          "Carina Dwarf", "Draco Dwarf", "Ursa Minor Dwarf", "Leo I", "Leo II"}

# Discs and blobs: radius (kpc), inclination and position angle of the line of nodes (degrees, east of north), near side
# +1 when the side past the line of nodes at PA + 90 is the far one; for the SMC an ellipsoid of three semi-axes instead
DISC_H = 0.1      # half the thickness, as a share of the radius: a disc seen edge on is a tenth as thick as it is wide
DISCS = {
    # van der Marel & Cioni 2001 (AJ 122, 1807): inclination 34.7, line of nodes 122.5, the north-east side nearer.
    # RC3's 25th-magnitude radius, 323 arcminutes. Thick, about 1:3, not a tenth (owner, 2026-12-28: an edge-on sliver):
    # its red clump is 3.44 +- 1.16 kpc deep along the line of sight over the disc, 4.0 +- 1.4 kpc over the bar
    # (Subramanian & Subramaniam 2009, A&A 496, 399), so 1.5 kpc either side of its plane. Its carbon stars' scale
    # height grows outward (van der Marel et al. 2002, AJ 124, 2639), a flare the ellipsoid does not draw
    "Large Magellanic Cloud": dict(r_arcmin=323.0, inc=34.7, pa=122.5, near=1, h_kpc=1.5,
                                   ref="van der Marel & Cioni 2001 (AJ 122, 1807), tilt and angle; RC3, size; "
                                       "Subramanian & Subramaniam 2009 (A&A 496, 399), thickness"),
    # drawn out along the line of sight, its north-east nearer: Scowcroft et al. 2016 (ApJ 816, 49), from its Cepheids
    "Small Magellanic Cloud": dict(axes_kpc=(2.5, 1.5, 6.0), pa=45.0,
                                   ref="Scowcroft et al. 2016 (ApJ 816, 49), depth along the line of sight"),
    # RC3's 25th-magnitude radius (95 arcminutes), Corbelli et al. 2010 (A&A 511, A89): inclination 77, angle 38,
    # the north-west side nearer
    # its bulge: Courteau et al. 2011 (ApJ 739, 20), half its light within about 1 kpc; drawn out to twice that
    "Andromeda Galaxy": dict(r_arcmin=95.3, inc=77.0, pa=38.0, near=1, bulge_kpc=(2.0, 1.4),
                             ref="Corbelli et al. 2010 (A&A 511, A89), tilt and angle; RC3, size; Courteau et al. 2011 (ApJ 739, 20), bulge"),
    # RC3 (35 arcminutes), Corbelli & Schneider 1997 (ApJ 479, 244): inclination 56, angle 23
    "Triangulum Galaxy": dict(r_arcmin=35.4, inc=56.0, pa=23.0, near=1,
                              ref="Corbelli & Schneider 1997 (ApJ 479, 244), tilt and angle; RC3, size"),
    # a Magellanic spiral seen nearly edge on, a thin streak whose half-light ellipse (ellipticity 0.82) as a dwarf's
    # ellipsoid would be a cigar: RC3's 25th-magnitude radius (19.1 arcminutes across) at its angle, 93, and its axis
    # ratio on the sky, log R25 0.71 (b/a 0.195; PGC, Paturel et al. 2003: 0.74). Tilted so that a disc DISC_H thick
    # shows that ratio (cos^2 i = (q^2 - h^2) / (1 - h^2): 80.3 degrees), its outline on the sky the measured one.
    # Thicker it could be only nearer edge on (0.195 at most, edge on), where its photograph, laid on the disc's plane
    # (galpics.ts), fades from Earth. Nothing here says which side is nearer; this close to edge on the two hardly differ
    "NGC 3109": dict(r_arcmin=9.53, ratio=10 ** -0.71, pa=93.0, near=1,
                     ref="RC3, size, angle and axis ratio (log R25 0.71), the tilt from that ratio"),
}


def fetch_catalogue():
    q = "-source=J/AJ/144/4&-out.max=unlimited&-out=SubG,n_Name,Name,MType,RAJ2000,DEJ2000,D,R1,PA,Ell,VMag,Mass"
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


def also_of(name):
    """Andromeda XIV is And XIV too."""
    return "And " + name.split()[1] if name.startswith("Andromeda ") else ""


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
        h_share = disc.get("h", DISC_H)
        # a tilt from the axis ratio on the sky, the disc h_share thick: cos^2 i = (q^2 - h^2) / (1 - h^2)
        inc = disc["inc"] if "inc" in disc else np.degrees(np.arccos(np.sqrt((disc["ratio"] ** 2 - h_share ** 2) / (1 - h_share ** 2))))
        t, i = np.radians(disc["pa"]), np.radians(inc)
        m, p = np.cos(t) * north + np.sin(t) * east, -np.sin(t) * north + np.cos(t) * east
        r = disc["r_kpc"] * 1000 if "r_kpc" in disc else d_pc * np.radians(disc["r_arcmin"] / 60)
        second = np.cos(i) * p + disc["near"] * np.sin(i) * los      # the side at PA + 90 tilted away (near = 1)
        normal = np.cross(m, second)
        h = 1000 * disc["h_kpc"] if "h_kpc" in disc else r * h_share
        return [m * r, second * r, normal * h], r
    rh = d_pc * np.radians(g["rh"] / 60)
    t = np.radians(g["pa"] or 0.0)
    m, p = np.cos(t) * north + np.sin(t) * east, -np.sin(t) * north + np.cos(t) * east
    b = rh * (1 - (g["ell"] or 0.0))
    return [m * rh, p * b, los * np.sqrt(rh * b)], rh


def bulge_of(axes, disc):
    """A disc's bulge: across, in the disc's plane, and up, along its axis; None without one."""
    if not disc or "bulge_kpc" not in disc:
        return None
    across, up = (1000 * x for x in disc["bulge_kpc"])
    unit = [a / np.linalg.norm(a) for a in axes]
    return [unit[0] * across, unit[1] * across, unit[2] * up]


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
        free = r["SubG"] not in ("MW", "M31") and r["Name"] not in OTHERS
        if r["Name"] in SKIP or (free and "L" not in r["n_Name"].split(",") and r["Name"] not in N3109):
            continue
        name = NAMES.get(r["Name"], r["Name"])
        g = dict(rh=num(r["R1"]), pa=num(r["PA"]), ell=num(r["Ell"]))
        disc = DISCS.get(name)
        if g["rh"] is None and not disc:
            continue
        ra, dec, d_pc = sexagesimal(r["RAJ2000"], True), sexagesimal(r["DEJ2000"], False), num(r["D"]) * 1000
        if name in ours:                                       # on its stars, as the atlas draws them
            ra, dec, d_pc = ours[name][1], ours[name][2], ours[name][3] * 1000
        host = ("" if name in ("Andromeda Galaxy", "Triangulum Galaxy") else "MW" if r["SubG"] == "MW"
                else "N3109" if r["Name"] in N3109 else "LG" if free else "M31")
        out.append(dict(name=name, host=host, mtype=r["MType"], ra=ra, dec=dec, d=d_pc, g=g, disc=disc, mv=num(r["VMag"]),
                        mass=num(r["Mass"]), ref=SOURCE + (f"; {disc['ref']}" if disc else "")))
    have = {o["name"] for o in out}
    for name, ra, dec, dkpc, _, rh, *_ in clusters.GALAXIES:
        if name not in have and rh:
            out.append(dict(name=name, host="MW", mtype="dSph", ra=ra, dec=dec, d=dkpc * 1000, g=dict(rh=rh, pa=None, ell=None), disc=None,
                            mv=None, mass=None, ref="pipeline/clusters.py (discovery papers since 2015), round: no shape given"))
    gals = []
    for o in sorted(out, key=lambda o: o["d"]):
        c = recipe.placement(o["ra"], o["dec"], o["d"])
        axes, size = axes_of(o["ra"], o["dec"], o["d"], o["g"], o["disc"])
        gals.append(dict(
            name=o["name"], also=ALSO.get(o["name"], also_of(o["name"])), type=TYPES.get(o["mtype"], "Galaxy"), host=o["host"],
            c=[round(float(v), 1) for v in c], axes=[[round(float(v), 1) for v in a] for a in axes],
            bulge=[[round(float(v), 1) for v in a] for a in bulge] if (bulge := bulge_of(axes, o["disc"])) else None,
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
