# Changelog

What changed in each release of the Milky Way Atlas, latest first. See [`releases/`](releases/) for plans.

## 2.0 (unreleased)

Planned as 1.4; renamed 2.0 for its size.

### New

- **Metallicity and Age maps** use Gaia DR4. Each scale shows how many stars fall in each range. The colour and brightness chart uses the same colours. Drag along the scale or draw a box on the chart to filter stars. Stars with missing values appear dimmer. Star sheets show both values, mark the Sun and give an age range.
- **Select Light, Measured or Full** below the star count. Light starts with 16.7 million stars (255 MB, downloaded once). The map remembers the choice and returns to Light if streaming fails. Measured streams 111.7 million stars mostly placed by parallax. Full adds 1 billion Estimated stars. Cards identify estimates from Bailer-Jones et al. (2021) and show the distance range when parallax alone is too uncertain. Some members use the distance of the cluster or galaxy. Each streaming mode shows data use on first selection. Switching updates the count and keeps the camera and selected star in place.
- **Nearby galaxies** appear as 3D shapes with names: the Magellanic Clouds, Sagittarius, 26 more dwarf galaxies around the Milky Way, Andromeda with 33 satellites (M32, M110, NGC 147, NGC 185, IC 10 and the Andromeda dwarfs), and Triangulum. The twelve dwarfs of the Local Group that orbit neither the Milky Way nor Andromeda are there too, among them NGC 6822, IC 1613, WLM and Leo A, and just beyond the group NGC 3109 with Antlia and Sextans A and B. Dwarfs are soft ellipsoids. Andromeda, Triangulum and the Large Magellanic Cloud are thick discs at the real tilt, and Andromeda has a bulge. Each sits at the real place and size, and search finds it. The panel gives distance, the galaxy it orbits, size, brightness, star mass and the source. From far out, the Milky Way also shows as a disc and bulge. The camera can now go six million light-years from the Sun, far enough to fly to Andromeda and Triangulum, 2.5 million light-years away and beyond the stars on the map, and to the farthest of these galaxies, Sextans A at 4.7 million. Nearby galaxies are on by default under Show. Places has a Nearby galaxies list: Sagittarius with M54, the Magellanic Clouds, Fornax, Leo I, NGC 6822 and Andromeda. The globular cluster M4 joins the Halo list.
- **Local Group, a seventh view,** shows in Full only. It shows the whole group from 5.5 million light-years away: the Milky Way and Andromeda with the dwarf galaxies around each, and the dwarfs that orbit neither. Key 7.
- **Pictures of sixteen nearby galaxies** whose stars the map does not draw: Andromeda, Triangulum, M32, M110, NGC 147, NGC 185, IC 10, NGC 6822, IC 1613, WLM, Leo A, the Pegasus Dwarf Irregular, UGC 4879, NGC 3109 and Sextans A and B. Each shows the Digitized Sky Survey's photograph once it is a few pixels across, with the Milky Way's stars in front of it and the sky removed. From Earth's direction it is the photograph. Andromeda, Triangulum and NGC 3109 lie on their discs, so the picture turns with the disc; the others face the camera in the galaxy's shape. The fainter dwarfs keep their glow.
- **Height above the plane,** a map in all three of Light, Measured and Full. It colours each star by how far it is above or below the plane of the Milky Way: cyan below, white in the plane, magenta above. The scale runs from 100 to 100,000 light-years either side. Drag along it to filter stars.
- **Search by Gaia DR4 ID** for any star, including new stars in Measured and Full. For an Estimated star, search offers to switch to Full.
- **Stars table** under the star counter, behind a caret: the stars Light, Measured and Full draw, by kind, with what each downloads. The Everything row gives the whole download: 255 MB, 4.6 GB and 46 GB. The certainty slider sits below it and works in all three. The stars, the counter and the glow follow it.
- **Distance meter.** Measure in the dock, or L. The selected star or object is A and the next pick is B: stars, the Sun, planets, the Moon, probes, black holes, clusters, nebulae and galaxies. The distance shows with its range, in km up close (Earth to Moon, 365,000 km) and in million light-years far out (Galactic centre to Andromeda, 2.57 million). Show both frames the pair.
- **The glow in colour.** Zoomed out, the light of stars too far to draw one by one takes the colours of the map that is on, cell by cell, from the stars in each cell. It dims with a selection and shrinks with the certainty slider, as the stars do.
- **Download sizes on the maps.** In Measured and Full, Star type shows ~1.6 GB and Metallicity and Age ~1.3 GB.
- **Record link** in the head of every star sheet with a record: Gaia DR4 in the ESA archive, otherwise Hipparcos in VizieR.
- **About in Measured and Full** draws the whole build, not only the stars loaded so far.
- **Code on GitHub,** linked from the landing page, the menu and About.
- **Earth** reads "Planet. Mostly harmless."

### Changed

- Exposure now reaches its maximum 100,000 light-years from the Sun. It used to stop increasing at about 50,000 light-years, at just over half the current brightness there.
- **Landing line:** "1.11 billion real stars mapped in 3D from the Gaia catalogue."
- **One small card** for every pick: stars, the Sun, planets, the Moon, probes, structures, constellations and galaxies.
- **The dock** sits on the bottom edge in two rows, the views below. Galaxy, Top and Side sit together. On phones, search and the buttons share the top row.
- **A switch between Light, Measured and Full keeps** the selected star or the Sun, the distance meter, the map and its selection, and the slider.
- **Back from Credits** returns to the map as it was.
- **Clicking a cluster or other structure** turns the view to it, as clicking a star does.
- The head of a star sheet or structure panel stays at the top while scrolling.
- The Sun card gives its distance as Origin.

### Fixed

- **Less pop-in when flying on Full,** including into the galactic centre. Stars at the end of a flight arrive sooner: stars out of view make room for them at once, and reading the stars as they arrive takes about a fifth less time in the browser, so fewer frames are late.
- **Cluster and galaxy distances.** Using a shared distance removes apparent streaks towards the Sun. The map checks the proper motion and parallax of each star against globular clusters, large open clusters more than 1,600 light-years away and galaxies. For a match, it uses the better-known distance of the object and names the object on the card. A cluster or galaxy with stars that cannot be told from the field stars around it (more than a fifth of those that agree with it would be field stars) is left as it was. The Magellanic Clouds now appear 160,000 and 200,000 light-years away, and the core of Sagittarius and the dwarf galaxies with stars Gaia can tell apart from the Milky Way are at the distances of the galaxies, out to Leo I at 830,000 light-years. Before, the faint stars in them were put where a model of the Milky Way has stars, 15,000 to 50,000 light-years out, as fans above and below the disc.
- **Light uses the same cluster and galaxy distances.** In Light, 32,904 of the 16.7 million stars were still streaks along the line of sight. They now use the distance of the cluster or galaxy, by the same test, and the cards name the object. The star counts do not change.
- **R Coronae Borealis** now appears about 4,200 light-years away. The previous distance was 81,500 light-years. It was placed by the Hipparcos parallax, 0.04 ± 0.37 milliarcseconds, which gives no upper distance limit. The label was Measured. It now uses the Gaia parallax, which is good to within 43 percent. A naked-eye star with a parallax less than ten times the error is now labelled Uncertain, with the range. If the range has no far end, the star goes to the Bailer-Jones estimate, labelled Estimated, or is left out (one star). A Hipparcos star takes whichever record, Hipparcos or Gaia, has the parallax that is the larger multiple of the error. Variable stars that Gaia saw fainter than Hipparcos did are matched to the Gaia record, so 19 of them are no longer drawn twice.
- **Black holes:** labels and outlines no longer show inside the shadow, and the hard frame round the screen near a hole is gone.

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
