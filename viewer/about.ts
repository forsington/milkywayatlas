// The charts of the About panel (#44, #11), one per section, all from the atlas's own data. main.ts draws them for the
// mode on screen; the landing page draws them for Full before the map starts (landing.ts), from the build's own counts:
// pipeline/about_charts.py (charts.json and the three pictures of the map) and scripts/qhist.py (qhist.json). Light's
// picture and stars by distance were counted from stars.bin as it loaded, so on a phone the map stayed nearly black
// until all 255 MB were in (the phone smoke test, 2026-12-28); they come from the file once, at build time, now.
import { KIND_COLOUR, type Kind } from "./structures";
import aboutCharts from "./about/charts.json";
import qhist from "./qhist.json";

export const MAP_N = 384, MAP_R = 4000, DIST_LO = 0, DIST_STEP = 0.1, DIST_N = 47;
const PC_IN_LY = 3.2615637771674333;
const W = 384, fmt = (n: number) => n.toLocaleString("en-US");

export type AboutMode = "light" | "measured" | "full";
const WHAT = { light: "The Light stars", measured: "All Measured stars", full: "All Measured and Estimated stars" } as const;
const MAP_PIC: Record<AboutMode, string> = { light: new URL("./about/map-light.png", import.meta.url).href,
  measured: new URL("./about/map-measured.png", import.meta.url).href, full: new URL("./about/map-full.png", import.meta.url).href };
const pics: Partial<Record<AboutMode, HTMLImageElement>> = {};
const charts = aboutCharts as typeof aboutCharts & { light?: { stars: number; dist: number[] } };

export interface AboutData {
  mode: AboutMode;
  /** Light only: the counts made as stars.bin loads, where the build gave no picture or counts for Light */
  mapBins?: Uint32Array; distBins?: ArrayLike<number>; qHist?: ArrayLike<number>;
  /** the distance error the Stars slider allows now, and whether it allows any */
  relCut: number; all: boolean;
  /** markers per layer, once the structures are in */
  counts?: Record<Kind, number> | null;
  /** called when a picture of the map comes in after the charts were drawn */
  redraw: () => void;
}

/** The streamed trees' stars by certainty byte (qhist.json), for Measured and Full. */
export const treeQ = (mode: "measured" | "full") => mode === "full" ? qhist.v.map((n, q) => n + qhist.e[q]) : qhist.v;

export function drawAbout(d: AboutData) {
  const { mode } = d, at = charts[mode] ?? null;
  const span = fmt(Math.round(2 * MAP_R * PC_IN_LY / 1000) * 1000);
  document.getElementById("fig-map-cap")!.textContent =
    `${WHAT[mode]} seen from above the Milky Way, in a field ${span} light-years across. The Sun is in the middle, the galactic centre to the right.`;
  document.getElementById("fig-err-cap")!.textContent = mode === "full"
    ? "Measured and Estimated stars by the distance error from parallax alone. White bars show what the Stars slider lets in now."
    : `${mode === "light" ? "Light" : "Measured"} stars by distance error. White bars show what the Stars slider lets in now.`;
  document.getElementById("fig-dist-cap")!.textContent = `${WHAT[mode]} by distance from the Sun.`;
  // the map: log density, white on black, the Sun ringed
  {
    const cv = document.getElementById("fig-map") as HTMLCanvasElement, g = cv.getContext("2d")!;
    g.fillStyle = "#000"; g.fillRect(0, 0, MAP_N, MAP_N);
    if (mode !== "light" || charts.light) {
      // the picture, drawn the same way, once it is in
      const pic = pics[mode] ??= Object.assign(new Image(), { fetchPriority: "high", decoding: "async", src: MAP_PIC[mode] });
      if (pic.complete && pic.naturalWidth) g.drawImage(pic, 0, 0, MAP_N, MAP_N);
      else pic.addEventListener("load", d.redraw, { once: true });
    } else if (d.mapBins) {
      const img = g.createImageData(MAP_N, MAP_N), bins = d.mapBins;
      // scaled to the 99.5th percentile, so the crowd near the Sun does not wash the rest out
      const nz = [...bins].filter((v) => v > 0).sort((a, b) => a - b);
      const lm = Math.log1p(nz[Math.floor(nz.length * 0.995)] ?? 1);
      for (let i = 0; i < bins.length; i++) {
        const v = bins[i] ? Math.round(255 * Math.min(1, Math.pow(Math.log1p(bins[i]) / lm, 2.2))) : 0;
        img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }
    g.strokeStyle = "#fff"; g.lineWidth = 1.2; g.beginPath(); g.arc(MAP_N / 2, MAP_N / 2, 5, 0, Math.PI * 2); g.stroke();
    g.font = "11px Oxanium, sans-serif"; g.lineWidth = 3; g.strokeStyle = "#000"; g.fillStyle = "#ddd"; g.lineJoin = "round";
    const label = (t: string, x: number, y: number) => { g.strokeText(t, x, y); g.fillText(t, x, y); };
    label("Sun", MAP_N / 2 + 8, MAP_N / 2 - 7);
    g.textAlign = "right"; label("to the galactic centre \u2192", MAP_N - 8, MAP_N - 10); g.textAlign = "left";
  }
  const bars = (id: string, vals: ArrayLike<number>, labels: (i: number) => string, fill: (i: number) => string, H = 150) => {
    const el = document.getElementById(id)!, n = vals.length, top = 8, bot = 22, bw = W / n;
    const max = Math.max(1, ...Array.from(vals));
    let out = "";
    Array.from(vals).forEach((v, i) => {
      const h = (H - top - bot) * v / max;
      out += `<rect x="${(i * bw + 1).toFixed(1)}" y="${(H - bot - h).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="${fill(i)}"/>`;
      const l = labels(i); if (l) out += `<text x="${(i * bw + bw / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle">${l}</text>`;
    });
    el.innerHTML = out;
  };
  // stars by distance, 1 to 50,000 light-years on a log axis: ticks at 10, 100, 1,000 and 10,000 at the bin edges
  bars("fig-dist", at ? at.dist : d.distBins ?? new Array(DIST_N).fill(0), () => "", () => "#e8e8e8");
  {
    const el = document.getElementById("fig-dist")!, bw = W / DIST_N;
    for (let k = 1; k <= 4; k++) {
      const x = ((k - DIST_LO) / DIST_STEP * bw).toFixed(1);
      el.insertAdjacentHTML("beforeend", `<line x1="${x}" y1="128" x2="${x}" y2="132" stroke="#555"/><text x="${x}" y="143" text-anchor="middle">${fmt(10 ** k)} ly</text>`);
    }
  }
  // stars by distance error, white where the slider draws them now
  {
    // Light's own counts once the whole file is in (the page's stars.bin, whatever build), the build's until then
    const sum = (h: ArrayLike<number>) => { let n = 0; for (let i = 0; i < h.length; i++) n += h[i]; return n; };
    const qOf = mode !== "light" ? treeQ(mode) : d.qHist && sum(d.qHist) >= sum(qhist.light) ? d.qHist : qhist.light;
    const edges = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, Infinity], names = ["1%", "2%", "5%", "10%", "20%", "50%", "100%", "more"];
    const v = new Array(edges.length).fill(0);
    for (let q = 0; q < 256; q++) { const rel = Math.pow(10, q / 255 * 3.5 - 3); v[edges.findIndex((e) => rel <= e)] += qOf[q] ?? 0; }
    bars("fig-err", v, (i) => (i < 7 ? "≤ " : "") + names[i], (i) => d.all || edges[i] <= d.relCut * 1.001 ? "#e8e8e8" : "#444");
  }
  // the layers, in their own colours
  {
    const c = d.counts, el = document.getElementById("fig-layers")!;
    if (c) {
      const rows: [Kind, string][] = [["const", "Constellations"], ["glob", "Globular clusters"], ["open", "Open clusters"], ["assoc", "Young associations"], ["cloud", "Star-forming clouds"],
        ["gal", "Nearby galaxies"], ["planet", "Stars with planets"], ["wd", "White dwarfs"], ["bh", "Black holes"], ["pn", "Planetary nebulae"]];
      const max = Math.max(...rows.map(([k]) => c[k])), x0 = 130, rh = 26;
      el.innerHTML = rows.map(([k, name], i) => {
        const y = 10 + i * rh, w = (W - x0 - 50) * c[k] / max;
        return `<text x="0" y="${y + 12}" style="fill:#ccc;font-size:12px">${name}</text>` +
          `<rect x="${x0}" y="${y + 2}" width="${w.toFixed(1)}" height="13" rx="2" fill="rgb(${KIND_COLOUR[k]})"/>` +
          `<text x="${(x0 + w + 6).toFixed(1)}" y="${y + 12}" style="fill:#ccc;font-size:12px">${c[k]}</text>`;
      }).join("");
    }
  }
  // the two missions on a time line
  {
    const x = (yr: number) => 10 + (yr - 1985) / (2030 - 1985) * (W - 20);
    let out = `<line x1="${x(1985)}" y1="86" x2="${x(2030)}" y2="86" stroke="#555"/>`;
    for (const yr of [1990, 2000, 2010, 2020]) out += `<line x1="${x(yr)}" y1="83" x2="${x(yr)}" y2="89" stroke="#555"/><text x="${x(yr)}" y="103" text-anchor="middle">${yr}</text>`;
    const bar = (a: number, b: number, y: number, label: string, sub: string, anchor: "start" | "end") =>
      `<rect x="${x(a)}" y="${y}" width="${x(b) - x(a)}" height="10" rx="3" fill="#e8e8e8"/>` +
      `<text x="${anchor === "start" ? x(a) : x(b)}" y="${y - 18}" text-anchor="${anchor}" style="fill:#eee;font-size:12px">${label}</text>` +
      `<text x="${anchor === "start" ? x(a) : x(b)}" y="${y - 5}" text-anchor="${anchor}">${sub}</text>`;
    out += bar(1989.6, 1993.6, 60, "Hipparcos, 1989 to 1993", "836 stars in Light", "start");
    out += bar(2013.97, 2025.04, 60, "Gaia, 2013 to 2025", "16,711,918 stars in Light", "end");
    document.getElementById("fig-time")!.innerHTML = out;
  }
}
