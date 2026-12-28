<h1 align="center">StarDB</h1>

<p align="center"><img src="docs/atlas.gif" alt="The view pulls back from constellations seen from the Sun through nearby stars to the whole galaxy, then turns side on" width="640"></p>

<p align="center">A 3D map of the Milky Way in the browser. Light contains 16.7 million stars.<br><a href="https://stardb.space"><b>stardb.space</b></a></p>

Light uses stars brighter than Gaia magnitude 14 with positive parallax. Most distances come from parallax. Some naked-eye stars use estimates. Hipparcos supplies the brightest stars, which Gaia cannot measure well. All stars come from catalogues. Close-ups use the data of each star for size and colour. The surface illustrates that type of star. The map uses WebGPU and runs in Chrome, Edge, Safari 26, Firefox on Windows and Apple Silicon Macs, and on phones with WebGPU.

### Run it locally

```sh
make atlas   # then open http://localhost:5177
```

You need [uv](https://docs.astral.sh/uv/), [pnpm](https://pnpm.io/), `make` and a browser with WebGPU. The [pipeline](pipeline/README.md) downloads the catalogues from the ESA archive once. Allow about 2 hours. No account needed. `make check` runs the type check and the recipe tests.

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
