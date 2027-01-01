# Changelog

What changed in each release of StarDB, latest first. See [`releases/`](releases/) for plans.

## 2.0.7 (2027-01-01)

### Fixes

- **The sky darkens more gradually on the way in to a star.** Most of the light of the stars behind went out over a short stretch of the approach. It now fades evenly from much farther out.
- **Nearby galaxies have smaller dots,** so the Local Group view is less crowded.
- **Credits are shorter.** The section on serving and checks is gone.

## 2.0.6 (2026-12-31)

### New

- **A shared link shows a picture.** A link to StarDB, Credits or Wallpapers now previews with the Milky Way, a title and a line of text where it is posted.
- **A page for wrong addresses,** with a way back to StarDB. It was two words of plain text.

### Fixes

- **The sky comes back when you turn away from a star you are close to.** It stayed almost black with the star out of view ([#110](https://github.com/forsington/stardb/issues/110)). It now brightens as the star leaves the picture. Thanks to [lihua2223](https://github.com/lihua2223).
- **Links to the VizieR catalogues work again,** in Credits and on the card of a Hipparcos star. The mirror they pointed at sent visitors round in circles.

## 2.0.5 (2026-12-29)

### New

- **Wallpapers.** Ten pictures from StarDB for desktop, laptop and phone, each drawn at the size of the screen: the whole sky in starlight, the solar system, the neighbourhood, the galaxy, Sagittarius A*, Betelgeuse and the Sun up close, and more. Linked from the landing page, at /wallpapers.

### Fixes

- **Credits list the code.** Code comes first, with the main open source projects StarDB is built with, each linked with its licence.

## 2.0.4 (2026-12-29)

### Fixes

- **No dark band at the edge of the picture after turning.** Turning the view after a rest left a dark strip along two edges of where the view had been, until the stars were drawn again for the new direction. On a phone that took long enough to look like a box in the sky.
- **Inside the Magellanic Clouds the stars no longer wash the screen out white.** The exposure followed the distance from the Sun alone, so it was at its highest inside the Large Magellanic Cloud. It now follows the nearest of the Sun and the two Clouds. The Galaxy, Top, Side and Local Group views look as before.
- **Stars fill in sooner after a slow moment.** A flight or a burst of downloads on a phone lowered the number of stars drawn, and it then climbed back over ten seconds or stayed low. It now goes straight back to the number that drew smoothly before. The stars in view also download before those behind the camera.
- **Visits are counted again.** The site's own security rules blocked the Cloudflare Web Analytics script that Privacy in About describes, so no visits were counted.
- **The landing page's picture is sharp on high-resolution screens.** It was one size, 1600 pixels wide, and looked soft on a retina laptop. It now comes in three sizes. Each screen loads the one its width needs; a phone shows the smallest first, so the page opens fast, then swaps in a sharper one once it has loaded.

## 2.0.3 (2026-12-28)

### Fixes

- **Phones no longer run out of memory in Measured and Full.** The Galaxy view in Full reloaded the page on an iPhone, and Measured did too after a while. A phone now keeps fewer stars and maps at once, and draws the stars at a little less than its full screen resolution.

## 2.0.2 (2026-12-28)

### New

- **Download the data:** every star on the map as a table, on [Hugging Face](https://huggingface.co/datasets/forsington/stardb). Linked from About and Credits.

### Fixes

- **On a phone, the Stars control is a small chip** under the star counter, such as "Light 15.7M". A tap opens Light, Measured, Full and the slider in a sheet along the bottom edge. Cards no longer sit under it.
- **The slider drags with a finger.** On a phone it could only be tapped.
- **A pinch only zooms.** It no longer slides the view sideways as well. Two fingers moved together still slide it.
- **Every card has a fly button and a close button** at its right, planets, the Moon, spacecraft, galaxies, clusters, arms, constellations and the Local Bubble among them. A planet's panel had lost its close button under its head.
- **Clicking an arm of the galaxy turns the view to it,** and dragging then circles it, as for a cluster. The Local Arm did neither.
- **The switch to Full says what it can download in all:** up to 46 GB if you fly everywhere. Measured says its own, 4.6 GB.
- **The map at the top of About shows at once** in Light too. It waited for all 255 MB of stars to load, half a minute on a phone.
- **A phone draws its most stars sooner.** In the Galaxy view it started low and took minutes to climb. A phone saving power, at 30 frames a second, no longer drops to the fewest stars.
- **The loading bar moves from the first byte.** It says how many stars it will count to at once, and in Measured and Full its line covers the files read before the stars too. On a slow line it stood at "0 stars" for ten seconds.
- **Credits opens in a panel like About,** with the same × to close it. The map behind it stays as you left it, and Back closes it.
- **Search on a phone:** tapping the search box no longer zooms the page in, and with the keyboard up the dock sits right on it, the rest of the map in place.
- **The dock hugs the bottom edge** on a phone, upright and on its side: the band under the views is gone, with room kept for the home indicator.

## 2.0.1 (2026-12-28)

### Fixes

- **The map opens with the Sun in view,** in front of Orion, as the Sky view shows it. It opened just past the Sun, too near to see it, until you pressed Sky.

## 2.0 (2026-12-28)

### New

- **1.11 billion stars.** Pick Full under the star counter, and the map streams every Gaia DR4 star with a parallax or a distance estimate as you fly. Measured streams the 111.7 million placed mostly by their own parallax. Light, 16.7 million stars in one 255 MB download, is still where you start, and the map remembers your pick.
- **Fly to Andromeda.** 80 nearby galaxies stand at their real places, sizes and tilts: the Magellanic Clouds, Sagittarius and the other dwarfs round the Milky Way, Andromeda with 33 satellites, Triangulum, and the dwarfs that orbit neither. The camera now goes six million light-years out. Search finds each one, and its panel gives distance, size, brightness and star mass.
- **Photographs of 16 galaxies** the map has no stars for, among them Andromeda, Triangulum and NGC 6822. Each appears from the Digitized Sky Survey once it is a few pixels across, with the Milky Way stars in front of it. Seen from Earth, it looks as in the photograph.
- **Local Group, a seventh view.** In Full, key 7 shows the whole group from 5.5 million light-years: the Milky Way and Andromeda with the dwarfs round each, and the dwarfs that orbit neither.
- **Metallicity and Age maps** from Gaia DR4. Colour the stars by either, then drag along the scale or draw a box on the colour-brightness chart to single some out. Star sheets show both values.
- **The glow takes the colours of the map.** Zoomed out, stars too far to draw one by one show as a glow. It now takes the colours of the map that is on, from the stars in each patch, and dims with a selection and the certainty slider as the stars do. Before, it stayed grey.
- **Height above the plane,** a new map: cyan below the plane of the Milky Way, white in it, magenta above, out to 100,000 light-years either side.
- **Distance meter.** Press Measure in the dock, or L, then pick two stars or objects: planets, the Moon, black holes, clusters, galaxies. It gives the distance with its range, from km up close (Earth to Moon, 365,000 km) to millions of light-years (Galactic centre to Andromeda, 2.57 million).
- **Stars table** under the star counter: how many stars Light, Measured and Full draw, by kind, and what each downloads, up to 46 GB for everything in Full. The certainty slider below it now works in all three.
- **Search by Gaia DR4 ID** finds any star. For an Estimated star, search offers to switch to Full.
- Map rows show their download size in Measured and Full, such as ~1.3 GB.
- A star sheet links to the record of the star: Gaia DR4 in the ESA archive, otherwise Hipparcos in VizieR.
- A GitHub link on the landing page, in the menu and in About.
- Earth reads "Planet. Mostly harmless."

### Changes

- **Milky Way Atlas is now StarDB,** at [stardb.space](https://stardb.space). The old address takes you there.
- **A switch between Light, Measured and Full keeps your place:** the camera, the selected star, the distance meter, the map and its selection, and the slider. A switch to Full moves the slider to any, since below it Full shows what Measured does.
- **One small card** for everything you pick, from stars and planets to clusters and galaxies.
- **The dock** sits on the bottom edge: search and buttons on top, the views below, with Galaxy, Top and Side together.
- Exposure keeps rising out to 100,000 light-years from the Sun. It used to stop at about 50,000.
- Back from Credits returns to the map as you left it.
- Clicking a cluster or other structure turns the view to it, as clicking a star does.
- The head of a star sheet stays in place while you scroll.
- The landing page reads "1.11 billion real stars mapped in 3D from the Gaia catalogue."
- The Sun card gives its distance as Origin.
- About reads as a story: what the map shows, how Gaia measures a distance (with a drawing of parallax), and what happens when it cannot. Its charts count all the stars of Measured or Full, not only those loaded so far. It opens from the landing page too, with the top view and charts, and has a Privacy section: no cookies, no trackers, server logs kept 90 days.

### Fixes

- **No more streaks pointing at the Sun.** Faint stars in globular clusters, distant open clusters and nearby galaxies were placed where a model of the Milky Way expects stars, so they showed as fans along the line of sight. They now take the distance of the cluster or galaxy, and the card names it. The Magellanic Clouds sit at 160,000 and 200,000 light-years, Leo I at 830,000. In Light this moves 32,904 stars.
- **Galaxies keep their shape.** The stars of the Magellanic Clouds, Sagittarius and the dwarf galaxies fill the outline drawn for each, the Large Cloud as a tilted disc. Sagittarius was a bar through its outline, pointing at the Sun.
- **The Large Magellanic Cloud is a thick disc,** a third as thick as it is wide, as its stars measure, not a thin sliver seen side on. Its outer stars form a round halo instead of streaks along the disc. NGC 3109's outline is the shape it has on the sky.
- **R Coronae Borealis** is about 4,200 light-years away, not 81,500. Its Hipparcos parallax gave no upper limit; it now uses the Gaia parallax. Naked-eye stars with a parallax under ten times its error are labelled Uncertain and show their range.
- 19 variable stars are no longer drawn twice.
- Near a black hole, labels and outlines no longer show inside the shadow, and the hard frame round the screen is gone.

## 1.3 (2026-12-23)

### New

- **Real pictures of stars.** The star sheets of Betelgeuse, Antares, π¹ Gruis and R Doradus show the star's surface as telescopes have seen it, with its credit. R Doradus's is a film from ALMA. Two words at the top of the sheet switch between the picture and the star drawn beside the Sun.
- **A sheet for the Sun,** with five pictures from NASA's Solar Dynamics Observatory, each in a different light. Step through them with the arrows beside the picture, a tap on it or the arrow keys. Its distance through the year, size, brightness, light, mass, age, rotation and what it is made of, drawn as every star's values are, with the published figures and their sources below.
- **Jets from black holes.** GRS 1915+105, Cygnus X-1, V404 Cygni and MAXI J1820+070 throw out jets, a steady beam with knots travelling out along it, pointing the way radio telescopes have seen them.
- **A star counter** at the top right: how many stars are in view, and how many there are in all.
- **Fly to a star from its sheet,** with the same button as on the small card.
- **Variable stars by name.** Search finds R Doradus, RR Lyrae and some 6,000 more by their names as variable stars, and their sheets are titled by them.
- **A logo:** the Sun as a white dot in a black circle with 33 rays. It stands beside the title, in browser tabs and on phone home screens.

### Changed

- **Stars look more like the night sky.** They are points of light whose brightness follows their magnitude, with a faint glow round the brightest, in every view. The bloom and lens of 1.2 are gone, and with them the two Glow dials. The landing page's picture and the film for browsers without WebGPU show the new look.
- **Black holes up close are sharper and faster.** Light that has gone all the way round a hole shows as a thin ring at the edge of its shadow. The far side of a disc of gas shows as it was a moment earlier, because its light takes longer to arrive. When you hold still, the picture sharpens.
- **The film for browsers without WebGPU** is sharp on Retina screens and flies between the views instead of cutting. Phones get a smaller copy.
- R Doradus and π¹ Gruis have a published size in place of N/A.
- The credits page lists each picture, the jets' sources and the Sun's published values.

### Fixed

- Safari no longer stands still for seconds on the way to Cygnus X-1.
- The gas round Sagittarius A* looks the same below its plane as above. Seen side on, it was cut off at a level line.
- A structure's name no longer comes up over the star sheet when the sky moves under a resting mouse.

## 1.2.1 (2026-12-21)

### New

- **A handle on the small card** at the top of the screen, to drag it out of the way. It goes back to its place when you pick something else.
- **The version** in a corner of the landing page, linking to this changelog.

### Changed

- The stars download from a content delivery network: faster for most visitors, and many can arrive at once. If it fails, the atlas falls back to its own server.
- The solar system is the second view in the dock, after the sky. The keys follow: 1 Sky, 2 Solar system, 3 Neighbourhood, 4 Galaxy, 5 Top, 6 Side.

### Fixed

- A long flight, to Cygnus X-1 for example, no longer pauses with the camera looking sideways and then swings round. It turns toward where it is going from the start.
- The atlas no longer stalls the first time you come near a black hole.
- The page no longer scrolls on phones.

## 1.2 (2026-12-21)

### New

- **A star up close.** Fly to a star and its surface churns: dark filaments, white-hot active regions with loops above them, a glowing edge and eruptions, the way the Sun looks in extreme ultraviolet. Every star has it, in its own size and colour. The surface itself is drawn, not measured. Where a star's size is not known, it is drawn at the size its brightness and colour suggest, and its card says N/A.
- **Black holes up close.** Thirty of them, from Gaia BH21, 650 light-years away, to Sagittarius A* at the centre. Each is drawn at the size its mass gives it and bends the light of the atlas's own stars around it. The ones known to feed have a disc of hot gas.
- **The solar system.** A sixth view: the Sun, the eight planets where they are today, the Moon, Voyager 1 and 2, New Horizons, and the points where the Voyagers crossed the heliopause. Up close the planets and the Moon wear NASA's image maps.
- **Maps.** A Maps button colours the stars by temperature, as always, or by star type: main sequence, subgiants, giants and white dwarfs, corrected for dust. Click a type, or drag a box on the colour and brightness chart, to single those stars out.
- **More kinds of objects:** 2,917 stars with planets, with their 3,948 planets listed in the star sheets, 148 white dwarfs and 403 planetary nebulae.
- **A speedometer** under the distance: your speed as a multiple of the speed of light, and stars that stretch into streaks as you go faster.
- **Places in groups,** 21 of them now, with seven black holes, Voyager 1 and the Helix Nebula.
- **Search finds stars that cannot be placed,** and says why.
- **A short film of the atlas** on the landing page for browsers without WebGPU.

### Changed

- The atlas opens close to the Sun, with the Sun as a disc.
- Flying to a star lands at the same distance from every star up to ten times as wide as the Sun, so you can compare their sizes. Bigger stars are seen from farther back, and the largest do not fit the screen.
- The atlas opens after the brightest 8.4 million stars, half the download. The rest arrive while you look around.
- What you have picked stays still on the screen while you circle it, and the wheel moves smoothly.
- A star with no measured colour shows N/A for its size and temperature.

### Fixed

- Clicking a star in a constellation picks the star, not the constellation.

## 1.1 (2026-12-20)

### New

- **A new look.** A dock at the bottom holds search, five views, Places and the menu. The controls are black and white, and colour is kept for what is drawn in space. The type is Oxanium.
- **Five views:** Sky, Neighbourhood, Galaxy, Top and Side.
- **Phones and tablets.** Touch controls: one finger turns, a pinch moves, two fingers slide, a tap picks and a double tap flies. Phones that cannot hold all 16.7 million stars draw the brightest 8.4 million and say so.
- **Places.** Thirteen places to fly to, from Proxima Centauri to the galactic centre.
- **The star sheet.** One pane: the star next to the Sun at true scale, then its size, temperature and light against the Sun's, then every fact in one column.
- **Star sizes.** Worked out from each star's light and temperature (Torres 2010). Where that cannot be done, a published size: measured discs from the JMDC catalogue, or a published radius, such as Betelgeuse's from Joyce et al. 2020.
- **About this atlas.** One panel with five charts drawn from the atlas's own data.
- **A controls card** on the first visit, and a ? button to open it again.

### Changed

- Distance error is coloured green to red, so it can't be mistaken for a star's colour.
- Every scale reads low on the left and high on the right.
- Lines and labels are drawn on a canvas, which is faster than SVG.
- On phones, panels sit low and leave what they describe in view.
- The camera stops 200,000 light-years from the Sun.
- The address bar keeps only what you changed.

### Fixed

- A double-click flies to the star you clicked, not to the one picked before.
- Dragging circles the picked star only while it is on screen.
- Searching for a star's name finds the star before a structure of the same name (Polaris).
- The star's tag no longer covers its star.

## 1.0 (2026-12-20)

The first public release, at [milkywayatlas.space](https://milkywayatlas.space).

- 16.7 million stars from Gaia DR4 and Hipparcos, each placed by its own measured parallax, in WebGPU.
- A landing page with a picture rendered from the real stars, and a credits page listing every catalogue and its licence.
- Layers: constellations, globular and open clusters, young associations, star-forming clouds, the Radcliffe Wave, the Local Bubble, and the spiral arms and bar.
- Search by name or catalogue number, and a card for every star.
- A certainty slider that hides stars whose distance is less sure.
- Slower computers draw fewer stars, brightest first, so the view stays smooth.
