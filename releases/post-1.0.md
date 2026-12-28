# StarDB after 1.0

Ideas for after the launch. The atlas was called Milky Way Atlas until 2.0. Each one gets grilled, assigned to a release, then split into issues with `/to-issues`.

Sources: the owner's notes (2026-12-19) and the [prototype map](https://github.com/forsington/stardb/issues/1)'s out-of-scope list. The public address and the production setup moved from that list to [1.0](1.0.md).

## 1.1

Shipped 2026-12-20, planned in [1.1](1.1.md) (grilled 2026-12-20): the design pass, phones and tablets, the overlay on a canvas, the expanded info panel, places to look at, the controls card, the README with a GIF.

## 1.2

Shipped 2026-12-21, planned in [1.2](1.2.md) (grilled 2026-12-20): the solar system, the speedometer, new objects, maps, a star up close, CI, a video for browsers without WebGPU, a faster first load, and the public post. The public posts were dropped on 2026-12-22.

## 1.3

Shipped 2026-12-23, planned in [1.3](1.3.md) (grilled 2026-12-22): the look (stars as pinpricks of light until you are close, [#80](https://github.com/forsington/stardb/issues/80)), black holes up close made sharper and faster, real pictures of four stars and of the Sun in the side panel, fly-to from the star sheet ([#84](https://github.com/forsington/stardb/issues/84)), and the logo.

## 2.0 (planned as 1.4)

Shipped 2026-12-28, planned in [2.0](2.0.md) (grilled 2026-12-22, built in parallel with 1.3): 1.11 billion stars behind a selector (Light 16.7 million, Measured 111.7 million, Full with the Estimated stars), streamed as you fly; 80 galaxies of the Local Group at their real places, the Magellanic Clouds with their stars; a Local Group view; maps of metallicity, age and height above the plane; the distance meter. The rename to StarDB, and every star as a table on [Hugging Face](https://huggingface.co/datasets/forsington/stardb) (2.0.2). See the [changelog](../CHANGELOG.md).

## 2.1 (planned as 1.5)

Not grilled yet: [2.1](2.1.md) holds what was set aside during the 2.0 smoke test, among them nebulae and gas clouds in 3D, the moons of the other planets and the dwarf planets, stellar streams and the disc warp.

## Later

- **Sponsors.** Dropped from 1.1 (2026-12-20). The Gaia and Hipparcos data are CC BY-NC 3.0 IGO, and ESA's archive terms ask for authorisation before any use that "directly or indirectly generates a financial gain". Only with ESA's written OK.
- **A fallback renderer for browsers without WebGPU.** 1.2 shows a video instead. A WebGL2 renderer is about four to six sessions, and keeps both in step after.
- **Visit counts in the owner's weekly review.**
- **Real extents for star-forming clouds.** Filed 2026-12-20. [2.1](2.1.md) asks for nebulae and gas clouds in 3D. Today each cloud is a + and a name, because the catalogue (Zucker et al. 2020) gives a distance and a position but no size. Find a catalogue with sizes or shapes, and draw the clouds from it. Never a made-up size.
- **Pulsars with a measured parallax** (418 in the ATNF catalogue) and **star-forming regions with radio parallaxes** (about 200, Reid et al. 2019).
- **The 3D dust map** (Edenhofer et al. 2024), volume-rendered.
- **Show how different stars are in size.** Filed 2026-12-20. Stars range from red dwarfs a tenth of the Sun's size to supergiants like Betelgeuse, hundreds of times bigger. Find a way to see and compare that, for example the picked star beside the Sun at true scale, or a size scale in the star sheet. The radius each star is drawn at, from its brightness and colour, already exists in the viewer.
- **A spinning black hole.** Moved out of 1.3 (2026-12-22). A spinning (Kerr) hole: the inner edge of the disc moves in with spin (Bardeen, Press and Teukolsky 1972) and the shadow turns D-shaped (Gralla and Lupsasca 2020, arXiv:1910.12881 and 1910.12873). Published spins exist for some X-ray binaries (Cygnus X-1, GRS 1915+105), each from a model fitted to X-ray spectra; each is checked against its paper before use, and a hole without one stays without spin. The cost: rays round a spinning hole leave their plane, so 1.3's baked table of light paths no longer covers them and each frame costs much more.
- **Today's real Sun up close.** Parked 2026-12-22; 1.3 shows one static picture in the side panel instead. The prototype is kept on the branch `prototype/sun-today`: the Sun wearing NASA's latest pictures (SDO, STEREO), which the server would fetch from Helioviewer every few hours.
- **A star-field mode.** Parked 2026-12-22. A mode on top of 1.3's look that shows the sky as a long-exposure photograph does: many more stars, size carrying brightness, a halo round the brightest, no spikes. Four rounds; the last has buttons for star size and for the faintest star shown. The prototype is kept on the branch `prototype/look` (`?look=B&eye`); the story is on #80.

## New

- **An API.** The pipeline has normalised a lot of data: placements, colours, certainty, names and cross-ids. Since 2.0.2 every star on the map is a [dataset on Hugging Face](https://huggingface.co/datasets/forsington/stardb); an API to query it is still open.
- **Other galaxies.** Shipped in [2.0](2.0.md): 80 galaxies of the Local Group, the Magellanic Clouds, Sagittarius and the other dwarfs with their stars, and photographs of 16 galaxies the map has no stars for.

## More stars

- **More stars than a browser draws at once,** and **stars fainter than G 14:** shipped in [2.0](2.0.md), streamed as you fly.

## More than measured placements

- **Stars with an estimated placement:** shipped in [2.0](2.0.md) as Full, in their own labelled layer. The modelling decision was made on 2026-12-22: verified by default, estimates one step away.
- **Model-based distances for uncertain stars.** 2.0's Full shows them; the certainty slider works in Light, Measured and Full.
- **A layer of synthetic objects.** A step after Full (+ Simulated), which 2.0 does not build. It needs its own requirements.

## More than stars

- **Planets, moons, nebulae, gas clouds, black holes, supernovae, stellar winds.** 1.2 added the solar system's planets, black holes and planetary nebulae; [2.1](2.1.md) asks for nebulae and gas clouds in 3D, and the moons and dwarf planets. The rest wait for measured distances or the modelling decision.
- **High-definition effects** beyond a glow. 1.2 added a star up close and bloom.
- **Stars moving over time.**

## Engineering

- **Draw the overlay in WebGPU.** Only if the canvas overlay in [1.1](1.1.md) is not enough. Lines, rings and glows as shaders; text needs a glyph atlas, the hard part. About three to five sessions. At launch, sky from the Sun with all layers on or off: Zen 80 or 120 fps, Safari 40 or 60.
