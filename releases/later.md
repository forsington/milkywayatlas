# Later

Ideas not yet given a release. What shipped is in each release's file and in the [changelog](../CHANGELOG.md); what comes next is in [2.1](2.1.md). Each idea here gets grilled, given a release, then split into issues with `/to-issues`.

## Stars

- **Show how different stars are in size.** Stars range from red dwarfs a tenth of the Sun's size to supergiants like Betelgeuse, hundreds of times bigger. Find a way to see and compare that, for example the picked star beside the Sun at true scale, or a size scale in the star sheet. The radius each star is drawn at, from its brightness and colour, already exists in the viewer.
- **A star-field mode.** A mode that shows the sky as a long-exposure photograph does: many more stars, size carrying brightness, a halo round the brightest, no spikes. Four rounds; the last has buttons for star size and for the faintest star shown. The prototype is kept on the branch `prototype/look` (`?look=B&eye`); the story is on [#80](https://github.com/forsington/stardb/issues/80).
- **Stars moving over time.**
- **A layer of synthetic objects,** which no catalogue lists: a step after Full (+ Simulated). It needs its own requirements.

## Other objects

- **Real extents for star-forming clouds.** Each cloud is a + and a name, because the catalogue (Zucker et al. 2020) gives a distance and a position but no size. Find a catalogue with sizes or shapes, and draw the clouds from it. Never a made-up size. [2.1](2.1.md)'s nebulae and gas clouds in 3D may cover it.
- **Pulsars with a measured parallax** (418 in the ATNF catalogue) and **star-forming regions with radio parallaxes** (about 200, Reid et al. 2019).
- **The 3D dust map** (Edenhofer et al. 2024), volume-rendered.
- **Galaxies beyond the Local Group.** Check whether there is a registry of galaxies like the one Gaia DR4 is for stars: one large open catalogue with a position and a distance for each. The map now draws the galaxies of the Local Group and a few just outside it, from McConnachie 2012. Look at how many galaxies it lists, how each distance was found (measured, or worked out from redshift), sizes and shapes, and the licence.
- **Supernovae and stellar winds,** once measured distances exist for them.
- **A spinning black hole.** A spinning (Kerr) hole: the inner edge of the disc moves in with spin (Bardeen, Press and Teukolsky 1972) and the shadow turns D-shaped (Gralla and Lupsasca 2020, arXiv:1910.12881 and 1910.12873). Published spins exist for some X-ray binaries (Cygnus X-1, GRS 1915+105), each from a model fitted to X-ray spectra; each is checked against its paper before use, and a hole without one stays without spin. The cost: rays round a spinning hole leave their plane, so the baked table of light paths no longer covers them and each frame costs much more.
- **Today's real Sun up close.** The side panel shows one static picture. The prototype is kept on the branch `prototype/sun-today`: the Sun wearing NASA's latest pictures (SDO, STEREO), which the server would fetch from Helioviewer every few hours.

## Drawing

- **High-definition effects** beyond the glow, the star up close and bloom.
- **Draw the overlay in WebGPU,** only if the canvas overlay is not enough. Lines, rings and glows as shaders; text needs a glyph atlas, the hard part. About three to five sessions. At 1.0, sky from the Sun with all layers on or off: Zen 80 or 120 fps, Safari 40 or 60.
- **A fallback renderer for browsers without WebGPU.** They get a film instead. A WebGL2 renderer is about four to six sessions, and keeps both in step after.

## Around the map

- **An API.** Every star on the map is a [dataset on Hugging Face](https://huggingface.co/datasets/forsington/stardb); an API to query it is still open.
