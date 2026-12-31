// The atlas viewer. Dev: serves data/look/ (stars.bin, meta.json) from outside git; /api goes to cards.py.
// Build: no publicDir, so the 3.5 GB of data stays out of dist/; server/serve.py serves the data files.
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { basename, resolve } from "node:path";
import { appendFileSync, createReadStream, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
// ticket #19: structures.json is built by structures.py into data/structures/, outside data/look so a re-export keeps it
// ATLAS_DATA names another data folder, as it does for cards.py and server/serve.py: a depth of data/sample-1.4 (ticket #99)
const data = process.env.ATLAS_DATA ? resolve(process.env.ATLAS_DATA) : fileURLToPath(new URL("../data", import.meta.url));
// a depth of the sample has no structures of its own: ATLAS_STRUCTURES names the file to draw, today's
const structures = resolve(process.env.ATLAS_STRUCTURES ?? resolve(data, "structures/look_structures.json"));
// #100: the tiles (?stars=tiles) from ATLAS_TILES, by default <data>/tiles: tiles.json and the build it names
const tiles = resolve(process.env.ATLAS_TILES ?? resolve(data, "tiles"));
const TILE_FILE = /^\/(tiles\.json|stars-[0-9a-f]{16}\/([a-z]\/(index\.bin|r[0-7]*\.(bin|t|c|m|a|p|gt|gm|ga|gq))|rows\.json|maps\.json))$/;   // a tree's folder: v, e; .c the short cards, .m .a .p the value maps' (#99), .gt .gm .ga their glow, .gq its shares by certainty
// 1.4's value maps, Metallicity and Age (#99, pipeline/value_maps.py): today's stars' files (/values/) from ATLAS_VALUES, by
// default <data>/maps-1.4/today; a tile build's side files from beside its tiles, else from ATLAS_TILE_MAPS, by default
// <data>/maps-1.4/<the tiles' folder name>
const values = resolve(process.env.ATLAS_VALUES ?? resolve(data, "maps-1.4/today"));
const tileMaps = resolve(process.env.ATLAS_TILE_MAPS ?? resolve(data, "maps-1.4", basename(tiles)));
// the maps' glow (pipeline/map_cells.py): beside the value maps, unless ATLAS_TILE_GLOW names another folder
const tileGlow = resolve(process.env.ATLAS_TILE_GLOW ?? tileMaps);
// the glow's shares by certainty (pipeline/map_shares.py, .gq): beside the glow, unless ATLAS_TILE_SHARES names another folder
const tileShares = resolve(process.env.ATLAS_TILE_SHARES ?? tileGlow);
const VALUE_FILE = /^\/(values\.json|mh\.bin|age\.bin)$/;
// the card and search server /api goes to: ATLAS_API, by default cards.py on its port
const api = process.env.ATLAS_API ?? "http://127.0.0.1:5178";
const here = fileURLToPath(new URL(".", import.meta.url));
// every page in viewer/ is built: index.html (the landing page and the atlas), credits.html and any added later
const pages = Object.fromEntries(readdirSync(here).filter((f) => f.endsWith(".html")).map((f) => [f.slice(0, -5), here + f]));
// ticket #89: browsers ask for /favicon.ico, and phones for /apple-touch-icon.png, whether or not a page links them. The pages'
// own links get hashed names in assets/; with no publicDir, the build also puts the icons at the root of dist/ under these names
const rootIcons = ["favicon.ico", "favicon.svg", "apple-touch-icon.png"];
// what a link to a page shows when it is shared: the page's own title and description, and share.jpg (1200 x 630, cut
// from landing-3200.webp and brightened, because previews are small), under a fixed name because other sites keep the
// address. The addresses must be whole ones. The front page says more than its own title: many previews leave the text out
const SITE = "https://stardb.space", SHARE_TITLE = "StarDB: 1.11 billion real stars in 3D";
const shareTags = (html: string, path: string) => {
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1], text = /<meta name="description" content="([^"]*)">/.exec(html)?.[1];
  if (!title || !text) return html;   // the 404 page has no description, and no preview
  const name = path.replace(/^.*\//, "").replace(/\.html$/, ""), url = `${SITE}/${name === "index" ? "" : name}`;
  const og = { type: "website", site_name: "StarDB", title: name === "index" ? SHARE_TITLE : title, description: text, url, image: `${SITE}/share.jpg`,
    "image:width": "1200", "image:height": "630", "image:alt": "The Milky Way toward its centre, drawn from the stars in StarDB" };
  return html.replace("</head>", Object.entries(og).map(([k, v]) => `<meta property="og:${k}" content="${v}">\n`).join("") +
    `<meta name="twitter:card" content="summary_large_image">\n</head>`);
};
// the star data as a public dataset (pipeline/hf_export.py): every page's __DATASET_URL__ becomes this link
const DATASET_URL = "https://huggingface.co/datasets/forsington/stardb";
// wallpapers.html's rows, from wallpapers.json: the files are on the CDN (deploy/cdn.py --wallpapers), at VITE_DATA_URL,
// which a deploy sets; in dev without it the links point at this site, which does not have them
type Wallpaper = { title: string; text: string; preview: string; files: { label: string; key: string; bytes: number }[] };
const wallBase = (process.env.VITE_DATA_URL ?? "").replace(/\/$/, "");
const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const wallpaperRows = (JSON.parse(readFileSync(new URL("./wallpapers.json", import.meta.url), "utf8")) as Wallpaper[]).map((w) => {
  const url = (key: string) => escHtml(`${wallBase}/${key}`);
  const links = w.files.map((f) => `<li><a href="${url(f.key)}">${escHtml(f.label)}</a><span>${(f.bytes / 1e6).toFixed(1)} MB</span></li>`).join("");
  return `<section class="wp"><a class="pic" href="${url(w.files[0].key)}"><img src="${url(w.preview)}" width="288" height="162" alt="${escHtml(w.title)}" loading="lazy"></a>` +
    `<div><h2>${escHtml(w.title)}</h2><p>${escHtml(w.text)}</p><ul>${links}</ul></div></section>`;
}).join("\n");
export default defineConfig(({ command }) => ({
  // dev serves data/look (3.5 GB); a build leaves it out, and server/serve.py serves the data files
  publicDir: command === "build" ? false : resolve(data, "look"),
  // rolldownOptions is Vite 8's name for rollupOptions
  build: { rolldownOptions: { input: pages } },
  plugins: [{ name: "structures", configureServer(s) {
    s.middlewares.use("/structures.json", (_req, res) => { res.setHeader("content-type", "application/json"); res.end(readFileSync(structures)); });
    s.middlewares.use("/values", (req, res) => {
      const path = (req.url ?? "").split("?")[0];
      if (!VALUE_FILE.test(path)) { res.statusCode = 404; return res.end(); }
      const file = resolve(values, path.slice(1));
      let size: number;
      try { size = statSync(file).size; } catch { res.statusCode = 404; return res.end(); }
      res.setHeader("content-type", path.endsWith(".json") ? "application/json" : "application/octet-stream");
      res.setHeader("content-length", String(size));
      createReadStream(file).pipe(res);
    });
    s.middlewares.use((req, res, next) => {
      const path = (req.url ?? "").split("?")[0], m = path === "/tiles.json" ? ["", "tiles.json"] : path.startsWith("/tiles/") ? TILE_FILE.exec(path.slice(6)) : null;
      if (!m) return next();
      let file = resolve(tiles, m[1]), st: { size: number; mtimeMs: number };
      try { st = statSync(file); } catch {
        file = resolve(tileMaps, m[1]);   // the value maps' side files, kept apart from the build
        try { st = statSync(file); } catch {
          file = resolve(tileGlow, m[1]);
          try { st = statSync(file); } catch {
            file = resolve(tileShares, m[1]);
            try { st = statSync(file); } catch { res.statusCode = 404; return res.end(); }
          }
        }
      }
      const size = st.size;
      res.setHeader("content-type", file.endsWith(".json") ? "application/json" : "application/octet-stream");
      res.setHeader("accept-ranges", "bytes");
      // cached as the CDN has it (deploy/: a build's files are immutable for a year, its folder named by the build), so
      // a revisit is answered by the browser here too and &netlog counts what the bucket would see; tiles.json, which
      // names the build, is asked for every time. The validators let the browser keep byte ranges (sparse entries)
      // maps.json is asked again each time too (#100): it is written by value_maps.py after the build, and Firefox kept
      // an empty copy from a visit made while it was being written ("no 1.4 maps: JSON.parse: unexpected end of data")
      const etag = `"${size.toString(16)}-${Math.round(st.mtimeMs).toString(16)}"`;
      res.setHeader("etag", etag);
      res.setHeader("last-modified", new Date(st.mtimeMs).toUTCString());
      if (m[1] === "tiles.json" || m[1].endsWith("maps.json")) res.setHeader("cache-control", "no-cache");
      else res.setHeader("cache-control", "public, max-age=31536000, immutable");
      if (req.headers["if-none-match"] === etag) { res.statusCode = 304; return res.end(); }
      // the pages of a tile are fetched as one byte range (bytes=a-b), as server/serve.py and the bucket serve them
      const r = /^bytes=(\d+)-(\d*)$/.exec(String(req.headers.range ?? ""));
      if (r && Number(r[1]) < size) {
        const start = Number(r[1]), end = Math.min(size - 1, r[2] ? Number(r[2]) : size - 1);
        res.statusCode = 206;
        res.setHeader("content-range", `bytes ${start}-${end}/${size}`);
        res.setHeader("content-length", String(end - start + 1));
        return createReadStream(file, { start, end }).pipe(res);
      }
      res.setHeader("content-length", String(size));
      createReadStream(file).pipe(res);
    });
  } }, {
    // &netlog (netlog.ts): the page's counts, appended to ~/.cache/mw-netlog/<session>.jsonl. Dev only: apply "serve"
    // keeps it out of a build, and server/serve.py has no such path
    name: "netlog", apply: "serve", configureServer(s) {
      const folder = resolve(homedir(), ".cache/mw-netlog");
      s.middlewares.use("/__netlog", (req, res) => {
        const session = /[?&]session=([0-9T-]{19})(&|$)/.exec(req.url ?? "")?.[1];
        if (req.method !== "POST" || !session) { res.statusCode = 400; return res.end(); }
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => {
          mkdirSync(folder, { recursive: true });
          appendFileSync(resolve(folder, session + ".jsonl"), Buffer.concat(chunks));
          res.statusCode = 204; res.end();
        });
      });
    },
  }, { name: "dataset-url", transformIndexHtml: (html: string) => html.replaceAll("__DATASET_URL__", DATASET_URL) },
  { name: "wallpapers", transformIndexHtml: (html: string) => html.replace("<!--wallpapers-->", wallpaperRows) },
  { name: "share-tags", transformIndexHtml: (html: string, ctx: { path: string }) => shareTags(html, ctx.path) },
  { name: "root-icons", generateBundle() {
    for (const f of [...rootIcons, "share.jpg"]) this.emitFile({ type: "asset", fileName: f, source: readFileSync(here + f) });
  } }],
  // polling: file events were being missed with several dev servers running, so stale code was served
  server: { proxy: { "/api": api }, watch: { usePolling: true, interval: 300 } },
}));
