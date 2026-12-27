"""Pictures of a few of the Milky Way's neighbours (try, owner 2026-12-27: "try a few but only ones we have no stars
for"): the galaxy as the sky survey photographed it, with the sky and the Milky Way's own stars in front of it taken
away, so the atlas can lay it on the galaxy's shape (galpics.ts).

Run from pipeline/:  uv run --no-project --with numpy --with scipy --with pillow python ../viewer/galpics.py
(writes viewer/pictures/galaxy-*.jpg, bundled by Vite)

Source: the Digitized Sky Survey (DSS2), red and blue plates, in the colour HiPS CDS made of them (CDS/P/DSS2/color),
cut out by CDS's hips2fits at the galaxy's centre (McConnachie 2012, as localgroup.py has it), north up, east left,
tangent-plane (TAN) projection, the HiPS's own pixel values (min_cut 0, max_cut 255). Licence: the DSS is copyright
(POSS-II plates, the north: California Institute of Technology; UK Schmidt plates, the south: UK SERC/PPARC and the
AAO Board), distributed by STScI; MAST's data-use page lets research, teaching and other non-profit uses take it
"freely and without restriction" with the source acknowledged, and forbids commercial use without the holders' leave.
The HiPS is CNRS/Unistra's, ODbL-1.0. Credit (the HiPS's obs_copyright, unaltered): "Digitized Sky Survey -
STScI/NASA, Colored & Healpixed by CDS".

Tried and not used: DESI Legacy Surveys DR10 (CC BY 4.0, the cleanest licence) has no Andromeda, M32 or M110, cuts
NGC 6822 into chip gaps and draws Triangulum as a patchwork; Pan-STARRS1's colour HiPS subtracts the sky so hard
that Andromeda's disc and M110 all but vanish.

What is done to each, nothing more:
  1. the Milky Way's stars in front of the galaxy are taken out: a pixel well above the median of its neighbourhood,
     and its rim, takes that median (twice: small stars, then the halos of bright ones). The atlas draws those stars
     itself, at their place; left in, they would ride on the galaxy's disc
  2. the sky: a plane fitted to what lies outside the galaxy's ellipse, taken away; for M32 that plane is mostly
     Andromeda's own light, which the Andromeda picture carries
  3. Andromeda's picture has M32 in it, in front of its disc, and the edge of M110: each is drawn as its own picture
     at its own place, so in Andromeda's its ellipse takes a plane fitted to Andromeda's light round it
  4. the edge: faded to black from FADE[0] to FADE[1] of the galaxy's ellipse (RC3's 25th-magnitude ellipse), so no
     square shows. The atlas adds the picture to the sky, black adding nothing
"""
import pathlib
import sys
import urllib.parse
import urllib.request

import numpy as np
from PIL import Image
from scipy import ndimage

OUT = pathlib.Path(__file__).resolve().parent / "pictures"
HIPS2FITS = "https://alasky.cds.unistra.fr/hips-image-services/hips2fits"
HIPS = "CDS/P/DSS2/color"
FADE = (0.75, 1.1)

# name in localgroup.json: centre (deg, McConnachie 2012), field across (deg), pixels across, and the ellipse the
# picture fades out at: semi-major axis (arcmin; RC3's 25th-magnitude radius, a little more for NGC 6822), axis ratio and
# position angle (deg, east of north): the discs' as localgroup.py has them, the dwarfs' McConnachie's
GALAXIES = {
    "Triangulum Galaxy": dict(file="galaxy-m33.jpg", ra=23.4621, dec=30.6599, fov=1.35, px=768, a=35.4, q=0.61, pa=23.0),
    "NGC 6822": dict(file="galaxy-ngc6822.jpg", ra=296.2404, dec=-14.8031, fov=0.5, px=512, a=10.0, q=0.77, pa=150.0),
    "M32": dict(file="galaxy-m32.jpg", ra=10.6743, dec=40.8652, fov=0.2, px=384, a=4.4, q=0.73, pa=159.0),
    "M110": dict(file="galaxy-m110.jpg", ra=10.0920, dec=41.6853, fov=0.45, px=512, a=11.0, q=0.58, pa=28.0),
    # after its two companions: their pictures are taken out of it
    "Andromeda Galaxy": dict(file="galaxy-m31.jpg", ra=10.6847, dec=41.2690, fov=3.4, px=1024, a=95.3, q=0.32, pa=38.0,
                             minus=["M32", "M110"]),
}


def fetch(g, cache):
    path = cache / g["file"].replace(".jpg", "-dss2.jpg")
    if not path.exists():
        q = urllib.parse.urlencode(dict(hips=HIPS, width=g["px"], height=g["px"], fov=g["fov"], projection="TAN",
                                        ra=g["ra"], dec=g["dec"], format="jpg", min_cut=0, max_cut=255))
        path.write_bytes(urllib.request.urlopen(f"{HIPS2FITS}?{q}", timeout=180).read())
    return np.asarray(Image.open(path).convert("RGB")).astype(np.float32) / 255


def ellipse_r(g, n):
    """Each pixel's distance from the centre in units of the galaxy's ellipse (1 on it)."""
    scale = g["fov"] * 60 / n                         # arcmin per pixel
    y, x = np.mgrid[0:n, 0:n] + 0.5 - n / 2
    east, north = -x * scale, -y * scale              # east left, north up
    t = np.radians(g["pa"])
    major = north * np.cos(t) + east * np.sin(t)
    minor = -north * np.sin(t) + east * np.cos(t)
    return np.hypot(major / g["a"], minor / (g["a"] * g["q"]))


def unstar(img, size, k):
    """Pixels k above the median of their size-pixel neighbourhood, and a rim round them, take that median."""
    lum = img.mean(axis=2)
    med = np.stack([ndimage.median_filter(img[..., c], size=size) for c in range(3)], axis=2)
    star = lum - med.mean(axis=2) > k
    star = ndimage.binary_dilation(star, iterations=max(1, size // 4))
    out = img.copy()
    out[star] = med[star]
    return out, star.mean()


def minus(img, g):
    """Each companion's place in this picture takes a plane fitted to the light in a ring round it: the smooth light of
    this galaxy's disc there, without the companion (whole to 1.2 times its ellipse, faded in to 1.6)."""
    n, scale = img.shape[0], g["fov"] * 60 / img.shape[0]        # arcmin per pixel
    y, x = np.mgrid[0:n, 0:n] + 0.5
    for name in g.get("minus", []):
        c = GALAXIES[name]
        cx = n / 2 - (c["ra"] - g["ra"]) * np.cos(np.radians(g["dec"])) * 60 / scale
        cy = n / 2 - (c["dec"] - g["dec"]) * 60 / scale
        t = np.radians(c["pa"])
        east, north = -(x - cx) * scale, -(y - cy) * scale
        r = np.hypot((north * np.cos(t) + east * np.sin(t)) / c["a"], (-north * np.sin(t) + east * np.cos(t)) / (c["a"] * c["q"]))
        ring = (r >= 1.3) & (r < 2.2)
        if (r < 1.6).any() and ring.sum() > 10:
            A = np.stack([np.ones(ring.sum()), x[ring], y[ring]], axis=1)
            w = np.clip((1.6 - r) / 0.4, 0, 1)[..., None]
            for k in range(3):
                coef, *_ = np.linalg.lstsq(A, img[..., k][ring], rcond=None)
                plane = coef[0] + coef[1] * x + coef[2] * y
                img[..., k] = img[..., k] * (1 - w[..., 0]) + plane * w[..., 0]
    return img


def process(name, g, cache):
    img = fetch(g, cache)
    n = img.shape[0]
    img, s1 = unstar(img, 7, 0.06)
    img, s2 = unstar(img, 21, 0.12)
    r = ellipse_r(g, n)
    # the sky: a plane per colour, fitted outside the ellipse
    out = r > 1.15
    y, x = np.mgrid[0:n, 0:n] / n
    A = np.stack([np.ones(out.sum()), x[out], y[out]], axis=1)
    for c in range(3):
        coef, *_ = np.linalg.lstsq(A, img[..., c][out], rcond=None)
        img[..., c] -= coef[0] + coef[1] * x + coef[2] * y
    img = np.clip(img, 0, 1)
    img = minus(img, g)
    t = np.clip((FADE[1] - r) / (FADE[1] - FADE[0]), 0, 1)
    img *= (t * t * (3 - 2 * t))[..., None]
    path = OUT / g["file"]
    Image.fromarray((img * 255 + 0.5).astype(np.uint8)).save(path, quality=88, optimize=True, progressive=True)
    print(f"{path.name}: {n} px, {path.stat().st_size / 1024:.0f} KB, stars taken out {s1:.1%} + {s2:.1%} of pixels")


def main():
    cache = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else OUT.parent.parent / "data" / "galpics"
    cache.mkdir(parents=True, exist_ok=True)
    for name, g in GALAXIES.items():
        process(name, g, cache)


if __name__ == "__main__":
    main()
