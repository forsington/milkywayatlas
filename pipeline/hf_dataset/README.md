---
license: cc-by-nc-4.0
pretty_name: {TITLE} stars
size_categories:
- 1B<n<10B
task_categories:
- other
tags:
- astronomy
- astrophysics
- gaia
- stars
- milky-way
- 3d
- gaia-dr4
- star-catalog
- parallax
- tabular
configs:
- config_name: light
  data_files:
  - split: train
    path: data/light/*.parquet
  default: true
- config_name: full
  data_files:
  - split: train
    path: data/full/*.parquet
---

# {TITLE} stars

Every star the {TITLE} draws, one row a star: where it is in three dimensions, how far away it is and how sure that
distance is, its brightness, colour, metallicity, age and type. The map is at https://stardb.space. The code that
made these files is at https://github.com/forsington/stardb (`pipeline/hf_export.py`).

## Two configs

| config | rows | what |
| --- | --- | --- |
| `light` | 16,712,754 | The map's Light setting: the stars brighter than G 14 with a positive parallax, and the naked-eye stars. Brightest first, with their names. About 1.1 GB in one file. |
| `full` | 1,112,444,405 | The Measured and Estimated layers together: 111,684,569 stars placed by their parallax, and 1,000,759,836 placed by a distance estimate. Sorted by `source_id`. About 57 GB in 59 files. |

```python
from datasets import load_dataset
light = load_dataset("{REPO}", "light", split="train")
full = load_dataset("{REPO}", "full", split="train", streaming=True)
```

Each file is Parquet with zstd compression and row groups of 500,000 rows. `full` is sorted by `source_id`, so a reader
that filters on it (DuckDB, Polars, pyarrow) skips the row groups it does not need. A Gaia DR4 `source_id` holds the
star's HEALPix level-12 pixel (nested) in its top bits: `source_id >> 35`. So each file of `full` covers one piece of
the sky.

## Columns

| column | type | meaning |
| --- | --- | --- |
| `source_id` | int64 | Gaia DR4 source id. Empty for a few Hipparcos stars with no Gaia record. |
| `hip` | int32 | Hipparcos number, where the star has one on the map. |
| `catalogue` | string | The record the star is drawn from: `Gaia DR4` or `Hipparcos, new reduction`. Bright stars that Gaia measures poorly use Hipparcos. |
| `layer` | string | `full` only. `Measured` or `Estimated`: the map's layer that holds the star. |
| `placement` | string | How the distance was chosen: `measured`, `uncertain`, `estimated` or `object`. See below. |
| `object` | string | The star cluster or galaxy whose distance the star takes, where `placement` is `object`. |
| `ra`, `dec` | float64 | Direction on the sky, degrees, ICRS, epoch J2017.5 (Gaia DR4's). |
| `x`, `y`, `z` | float32 | Position in parsecs, galactic frame, with the Sun at 0, 0, 0. `x` points to the galactic centre, `y` along the galaxy's rotation, `z` to the north galactic pole. This is the position the map draws. |
| `distance_pc` | float32 | Distance from the Sun in parsecs. |
| `distance_near_pc`, `distance_far_pc` | float32 | The distance range: about two chances in three that the distance lies between these. `distance_far_pc` is empty when there is no far limit. |
| `phot_g_mean_mag` | float32 | Gaia G magnitude, as seen from Earth. |
| `bp_rp` | float32 | Gaia BP-RP colour, as seen. |
| `abs_mag_v` | float32 | Absolute V magnitude at the distance given here, as the map draws it. |
| `mh`, `mh_from` | float32, string | Metallicity [M/H] in dex, from Gaia DR4, and the module it comes from: `GSP-Phot`, `GSP-Spec` or `RR Lyrae`. |
| `age_gyr`, `age_lo_gyr`, `age_hi_gyr` | float32 | Age in billions of years from Gaia DR4's FLAME, with its 16th and 84th percentiles. Not given for stars under half the Sun's mass. |
| `star_type` | string | `main sequence`, `subgiant`, `giant` or `white dwarf`, from colour and absolute magnitude with Gaia's dust estimate removed. The map's Star type setting. |
| `proper_name` | string | `light` only. The IAU name, else the common name in the Hipparcos catalogue. |
| `designations` | string | `light` only. Bayer and Flamsteed designations, such as `α Lyr, 3 Lyr`. |
| `variable_name` | string | `light` only. The variable star name, such as `R Dor`. |

Empty values are nulls. Positions and distances are rounded as the map holds them: float32, and for `full` the
distance range to 1 part in 65,535 of the distance.

## How each distance was chosen

A parallax gives a distance as 1000 divided by the parallax in milliarcseconds. Where the parallax is not precise
enough, a distance estimate is used, or the distance of the cluster or galaxy the star belongs to.

- **measured.** The star's parallax, corrected for Gaia's zero-point bias, is at least ten times its allowed error.
  The allowed error is Gaia's stated error times 1.3 (2.6 for a poor fit or a flagged solution), with 7
  microarcseconds added for the uncertainty of the bias correction; for Hipparcos, twice the stated error. The range is
  1000 / (parallax plus or minus the allowed error).
- **uncertain.** A naked-eye star whose parallax misses that bar but is still larger than its allowed error. It is
  placed by its parallax anyway and its range shows how wide that is. In `light`, every star that misses the bar is
  placed this way.
- **estimated.** The photogeometric distance of Bailer-Jones et al. 2021, which combines the parallax, the star's
  colour and magnitude and a model of the galaxy. The range is that catalogue's 16th and 84th percentiles. Stars more
  than 25 kpc from the galactic centre are left out, as are stars on Gaia's list of the Magellanic Clouds' members
  that do not belong to a Cloud below.
- **object.** A member of a globular cluster, a rich open cluster farther than 500 pc, the Magellanic Clouds,
  Sagittarius or a dwarf galaxy of the Milky Way. A star is a member when it lies within the object's cone and its
  proper motion and parallax agree with the object's. It is placed at the object's distance, plus an offset for the
  object's depth fixed by its `source_id`, so a cluster is drawn as a ball. Its range is the object's distance and
  depth. An object is used only when it passes a purity test: of the stars that agree with it in its cone, at most a
  fifth may be expected from the field around it, counted in a ring or a control cone of the same area. Objects that
  fail are not used, and their stars keep their own distance.

Rows within 120 milliarcseconds of each other are one star: the one with a measured placement is kept, then the one
with the smaller parallax error.

## Counts

`full`, by layer and placement:

| | measured | uncertain | estimated | object |
| --- | --- | --- | --- | --- |
| Measured | 111,562,830 | 278 | 1 | 121,460 |
| Estimated | | | 979,425,958 | 21,333,878 |

The 21,455,338 stars placed at an object's distance belong to 10 galaxies (20,183,631 stars, 16,956,649 of them in
the Large Magellanic Cloud), 70 globular clusters (1,049,128) and 461 open clusters (222,579).

`light`: 16,712,754 stars, 16,711,918 drawn from Gaia DR4 and 836 from Hipparcos.

## How to cite

Cite this dataset, and the catalogues it is made from (Licence and attribution, below, lists them all):

```bibtex
@misc{stardb2026,
  title        = {{StarDB} stars: the stars of the {StarDB} map},
  author       = {Fors, Hampus},
  year         = {2026},
  howpublished = {\url{https://huggingface.co/datasets/{REPO}}},
  note         = {Version 2.0. Map: https://stardb.space}
}
@article{gaia2016,
  author  = {{Gaia Collaboration} and Prusti, T. and others},
  title   = {The {Gaia} mission},
  journal = {A\&A},
  volume  = {595},
  pages   = {A1},
  year    = {2016},
  doi     = {10.1051/0004-6361/201629272}
}
@article{bailerjones2021,
  author  = {Bailer-Jones, C. A. L. and Rybizki, J. and Fouesneau, M. and Demleitner, M. and Andrae, R.},
  title   = {Estimating Distances from Parallaxes. {V}. Geometric and Photogeometric Distances to 1.47 Billion Stars in {Gaia} Early Data Release 3},
  journal = {AJ},
  volume  = {161},
  pages   = {147},
  year    = {2021},
  doi     = {10.3847/1538-3881/abd806}
}
```

Gaia DR4 itself: Gaia Collaboration et al. 2026, Gaia Data Release 4: content and properties.

## Licence and attribution

Licence: CC BY-NC 4.0 (non-commercial). Contains data under CC BY-NC 3.0 IGO (ESA) and CC BY 4.0. Commercial use of
the Gaia and Hipparcos values needs ESA's authorisation (data.licences@esa.int).

This work has made use of data from the European Space Agency (ESA) mission Gaia (https://www.cosmos.esa.int/gaia),
processed by the Gaia Data Processing and Analysis Consortium (DPAC,
https://www.cosmos.esa.int/web/gaia/dpac/consortium). Funding for the DPAC has been provided by national
institutions, in particular the institutions participating in the Gaia Multilateral Agreement. Credit:
ESA/Gaia/DPAC. Cite Gaia Collaboration et al. 2016, A&A 595, A1; Gaia Collaboration et al. 2026, Gaia DR4: content
and properties.

Hipparcos: Credit: ESA. ESA 1997, ESA SP-1200; van Leeuwen 2007, A&A 474, 653.

Distances: Bailer-Jones, Rybizki, Fouesneau, Demleitner & Andrae 2021, AJ 161, 147 (CC BY 4.0, via the GAVO Data
Center). Changed: matched to Gaia DR4, converted to x, y, z.

Object distances and motions: Baumgardt & Vasiliev 2021, MNRAS 505, 5957 (database (C) Baumgardt et al. 2023);
Vasiliev & Baumgardt 2021, MNRAS 505, 5978; Hunt & Reffert 2024, A&A 686, A42; McConnachie 2012, AJ 144, 4;
Battaglia et al. 2022, A&A 657, A54; McConnachie & Venn 2020, AJ 160, 124.

Star names (`light`): IAU Catalog of Star Names (IAU WGSN); The Hipparcos and Tycho Catalogues, ESA 1997, Tables 4 to
6 of the identifications.

This research has made use of the VizieR catalogue access tool, CDS, Strasbourg, France (DOI 10.26093/cds/vizier).
