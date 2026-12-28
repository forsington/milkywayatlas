// Retakes landing.webp, the landing page's backdrop: the Milky Way toward the galactic centre from the Sun, drawn from
// the atlas's own stars, with nothing on it but the sky. Run it again whenever the look of the stars changes.
//   node retake-landing.mjs <atlas URL, e.g. http://localhost:5177> [out folder, default .] [widths, default 1600,2400,3200]
// Needs playwright-core (npm i playwright-core in a scratch folder) and Microsoft Edge (or set CHANNEL=chrome).
// Run from a copy in that folder, with MAIN_TS set to viewer/main.ts if the copy is not next to it.
// Every width is the same 1600 x 1000 CSS pixel view drawn at a pixel ratio of width / 1600, so the bigger pictures are
// the small one made sharper, not a wider field with smaller stars. 1600 is landing.webp (index.html's src), the others
// landing-<width>.webp (its srcset). Each is encoded as WebP in the browser, at the best quality that keeps it under its
// MAX_BYTES: the picture loads first. KEEP_PNG=1 keeps the screenshots too.
//
// The viewer draws a star's light into the screen's own pixels: a faint star's light goes to the four pixels round it,
// and a brighter star's point is never narrower than POINT_FLOOR of them. Drawn at twice the pixel ratio as it is, the
// Milky Way's glow is a quarter as bright and the points are half as wide in CSS pixels: a darker, sparser picture. So
// here, and only here, the splat pass is changed as it is compiled: a faint star's light is multiplied by the square of
// the pixel ratio, and the point is as wide in CSS pixels as at a pixel ratio of 1, with the same light in its middle.
// The glow round bright stars is sized in CSS pixels already. A picture at 2 then has about the light of the one at 1
// in every CSS pixel (the tone step takes some 8 % off the sharper faint stars), only sharper. The point's size at 1 is
// worked out from main.ts's own constants.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const main = fs.readFileSync(process.env.MAIN_TS || path.join(path.dirname(fileURLToPath(import.meta.url)), "main.ts"), "utf8");
const num = (name) => { const m = main.match(new RegExp(`const ${name} = ([0-9.]+);`)); if (!m) throw new Error(`${name} not in main.ts`); return +m[1]; };
const R1 = Math.max(num("POINT_R"), num("POINT_FLOOR") / 2 / Math.sqrt(1 - 0.5 ** (1 / num("POINT_POW"))));   // as main.ts at a pixel ratio of 1

const [url = "http://localhost:5177", dir = ".", widths = "1600,2400,3200"] = process.argv.slice(2);
const W = 1600, H = 1000;
const MAX_BYTES = { 1600: 420_000, 2400: 760_000, 3200: 1_300_000 };
// the camera: from the Sun, looking 3.5 degrees of longitude past the galactic centre and 11.25 degrees below the plane,
// so the band crosses the upper half with the centre a little right of the middle; a 70 degree field of view
const YAW = 3.5, PITCH = -11.25, FOV = 70;

const b = await chromium.launch({ channel: process.env.CHANNEL || "msedge", headless: true, args: ["--enable-unsafe-webgpu"] });
for (const w of widths.split(",").map(Number)) {
  const out = path.join(dir, w === W ? "landing.webp" : `landing-${w}.webp`);
  const max = MAX_BYTES[w] ?? Math.round(MAX_BYTES[1600] * (w / W) ** 1.5);
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: w / W });
  await p.addInitScript(() => localStorage.setItem("milkywayatlas-controls-seen", "1"));
  await p.addInitScript((R1) => {
    const make = GPUDevice.prototype.createShaderModule;
    GPUDevice.prototype.createShaderModule = function (d) {
      let code = d.code;
      if (code.includes("fn splat(")) {
        const swaps = [
          ["let area = 3.14159265 * frame.pointR * frame.pointR", `let area = 3.14159265 * ${R1} * ${R1}`],
          ["let c = rgb * (min(b, KNEE * 2.1) * keep * (1.0 - point));", "let c = rgb * (min(b, KNEE * 2.1) * keep * (1.0 - point)) * frame.cssPx * frame.cssPx;"],
          ["frame.pointR", `(${R1} * frame.cssPx)`],
        ];
        for (const [a, b] of swaps) {
          if (!code.includes(a)) { window.__retakeMiss = a; break; }
          code = code.split(a).join(b);
        }
        window.__retakeSwapped = (window.__retakeSwapped ?? 0) + 1;
      }
      return make.call(this, { ...d, code });
    };
  }, R1);
  await p.goto(`${url}/?enter&budget=1000`);
  await p.waitForFunction(() => window.mw && !document.documentElement.classList.contains("filling") && !document.querySelector("#landing"), null, { timeout: 600000 });
  const { miss, swapped } = await p.evaluate(() => ({ miss: window.__retakeMiss, swapped: window.__retakeSwapped }));
  if (miss || !swapped) throw new Error(`the splat pass has changed: ${miss ?? "no fn splat"} not found; update the swaps`);
  await p.waitForTimeout(15000); // every star in
  await p.addStyleTag({ content: ".ui, .panel, #starsctl, #starschip, #fade, #overlay, #tip, #stip { display: none !important; }" });
  await p.keyboard.press("Escape");
  // a millionth of a parsec (0.2 AU) ahead of the Sun, so the Sun is behind the camera
  await p.evaluate(([yaw, pitch, fov]) => {
    const mw = window.mw, r = Math.PI / 180;
    mw.cam.yaw = yaw * r; mw.cam.pitch = pitch * r; mw.cam.fov = fov * r;
    mw.cam.pos = [Math.cos(pitch * r) * Math.cos(yaw * r), Math.cos(pitch * r) * Math.sin(yaw * r), Math.sin(pitch * r)].map((x) => x * 1e-6);
  }, [YAW, PITCH, FOV]);
  await p.evaluate(() => new Promise((r) => { let i = 0; const f = () => (++i >= 120 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));
  const shot = await p.screenshot();
  if (process.env.KEEP_PNG) fs.writeFileSync(out.replace(/\.webp$/, ".png"), shot);
  const png = shot.toString("base64");
  const webp = await p.evaluate(async ([png, max]) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const c = new OffscreenCanvas(img.width, img.height); c.getContext("2d").drawImage(img, 0, 0);
    for (let q = 0.95; q > 0.3; q -= 0.05) {
      const blob = await c.convertToBlob({ type: "image/webp", quality: q });
      if (blob.size <= max || q < 0.35) return { q, bytes: [...new Uint8Array(await blob.arrayBuffer())] };
    }
  }, [png, max]);
  fs.writeFileSync(out, Buffer.from(webp.bytes));
  console.log(`${out}: ${w} x ${Math.round(H * w / W)}, quality ${webp.q.toFixed(2)}, ${webp.bytes.length} bytes`);
  await p.close();
}
await b.close();
