<h1 align="center">StarDB</h1>

<p align="center"><img src="docs/atlas.gif" alt="The view pulls back from constellations seen from the Sun through nearby stars to the whole galaxy, then turns side on" width="640"></p>

<p align="center">1.11 billion real stars mapped in 3D from the Gaia catalogue.<br><a href="https://stardb.space"><b>stardb.space</b></a></p>

Fly from the Sun to nearby stars, across the Milky Way and out to neighbouring galaxies, in the browser. Every star is a real star in a catalogue. Most come from Gaia, a satellite of the European Space Agency, and the brightest come from Hipparcos. Distances are measured by parallax for 111.7 million stars and estimated for the other billion.

The map opens in Light, with the 16.7 million stars brighter than magnitude 14. Measured has every star with a sure parallax, and Full has all 1.11 billion; both stream stars as you fly. StarDB needs WebGPU: Chrome, Edge, Safari 26, Firefox on Windows and Apple Silicon Macs, or a phone with WebGPU.

### Run it locally

```sh
make atlas   # then open http://localhost:5177
```

You need [uv](https://docs.astral.sh/uv/), [pnpm](https://pnpm.io/), `make` and a browser with WebGPU. The [pipeline](pipeline/README.md) downloads the catalogues from the ESA archive once. Allow about 2 hours. No account needed. This builds the stars of Light. `make check` runs the type check and the recipe tests.

### Documentation

- [The pipeline](pipeline/README.md): how to place stars from catalogue data and how much disk space you need
- [Glossary](GLOSSARY.md): terms used in the code and docs
- [Releases](releases/): release plans and proposed changes
- [Credits](https://stardb.space/credits.html): catalogues, datasets, authors and licences
- [The data](https://huggingface.co/datasets/forsington/stardb): every star on the map as a table, on Hugging Face

The 2022 proof of concept in Go and g3n is tagged `poc-2022-g3n`.

### Licence

- The code: [MIT](LICENSE)
- The data: each catalogue keeps a separate licence. Gaia and Hipparcos are CC BY-NC 3.0 IGO, the constellation figures CC BY-SA 4.0.
