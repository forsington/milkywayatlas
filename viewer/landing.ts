// The front door (#26): the landing page in front of the atlas. Nothing heavy loads until Enter.
// The atlas waits on enter(); ?enter skips the page on a browser that can run the atlas (for tests and development).
// ?film acts as a browser without WebGPU: the landing page shows the film and the message, and the atlas never starts,
// so the film can be seen on a machine that could run the atlas.
import { beginLoading, starsThatFit, STARS_IN_FILE } from "./loading";
import { dataUrl } from "./data";
import { atlasCounts } from "./tiles";
import { drawAbout } from "./about";
import { wireCredits } from "./credits";

export const MESSAGE = "StarDB needs WebGPU. Supported browsers include Chrome and Edge on Windows and macOS, Chrome on Android 12 " +
  "or later, Safari 26 on Mac, iPhone and iPad, and Firefox on Windows and on Apple Silicon Macs.";

function phoneOrTablet(): boolean {
  const ua = navigator.userAgent;
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (uaData?.mobile) return true;
  if (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(ua)) return true;
  if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return true; // iPadOS asks for the desktop site
  return matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
}

// #42: phones and tablets with WebGPU can enter too (iPhone and iPad on iOS 26, Android 12+ in Chrome); the answer is
// how many stars this device holds, 0 when it cannot run the atlas
async function canRun(): Promise<number> {
  if (!navigator.gpu || new URLSearchParams(location.search).has("film")) return 0;
  try {
    const adapter = await Promise.race([
      navigator.gpu.requestAdapter({ powerPreference: "high-performance" }),
      new Promise<null>((r) => setTimeout(() => r(null), 5000)),
    ]);
    return adapter ? starsThatFit(adapter.limits, STARS_IN_FILE) : 0;
  } catch { return 0; }
}

// #71: a browser that cannot run the atlas sees a short film of it in place of the still picture. With reduced motion
// asked for, or if the film is not on the server, the still stays. A narrow screen gets the film at 1280 x 720, a third
// of the size, which a phone's screen does not tell apart and mobile data notices; a browser too old to read a source's
// media takes it too. (#90)
function showVideo(landing: HTMLElement) {
  const still = landing.querySelector<HTMLImageElement>("img.sky");
  if (!still || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const v = document.createElement("video");
  v.className = "sky";
  v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true;
  v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); // iOS reads the attributes
  v.poster = dataUrl("atlas-poster.jpg");
  v.setAttribute("aria-label", "The view pulls back from the sky seen from the Sun, past nearby stars to the whole galaxy");
  const narrow = "(max-width: 960px)";
  for (const [src, type, media] of [[dataUrl("atlas-phone.webm"), "video/webm", narrow], [dataUrl("atlas-phone.mp4"), "video/mp4", narrow],
    [dataUrl("atlas.webm"), "video/webm", ""], [dataUrl("atlas.mp4"), "video/mp4", ""]]) {
    const s = document.createElement("source");
    s.src = src; s.type = type;
    if (media) s.media = media;
    v.append(s);
  }
  v.lastElementChild!.addEventListener("error", () => v.replaceWith(still)); // neither file there
  still.replaceWith(v);
  v.play().catch(() => {});
}

// The still picture, sharp everywhere: the browser first loads the file its srcset picks, the smallest one on a phone,
// so the page opens fast on mobile data. The picture covers the window (landing.css), 1.6 times the window's height wide
// when the window is upright, so an upright phone at three device pixels to one shows it some 4,000 pixels wide, and
// the 1600 file looked soft (owner, iPhone, 2026-12-29). Once the first file is in, the sharpest file the screen can
// use loads in the background and takes its place when decoded. Not on Save-Data, and not once the film has taken
// the picture's place.
function sharpen(img: HTMLImageElement) {
  const files = img.srcset.split(",").map((c) => c.trim().split(/\s+/)).map(([url, w]) => ({ url, w: parseInt(w) }))
    .filter((f) => f.url && f.w > 0).sort((a, b) => a.w - b.w);
  if (!files.length || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const need = Math.max(innerWidth, innerHeight * 1.6) * devicePixelRatio;
  const best = files.find((f) => f.w >= need) ?? files[files.length - 1];
  const after = () => {
    if (!img.isConnected || img.currentSrc.endsWith(best.url.replace(/^\./, ""))) return;
    const have = files.find((f) => img.currentSrc.endsWith(f.url.replace(/^\./, "")));
    if (have && have.w >= best.w) return;
    const big = new Image();
    big.src = best.url;
    big.decode().then(() => {
      if (!img.isConnected) return;
      img.removeAttribute("srcset"); img.removeAttribute("sizes");
      img.src = big.src;
    }).catch(() => {});
  };
  if (img.complete && img.naturalWidth) after(); else img.addEventListener("load", after, { once: true });
}

/** Stars in words, as the landing page says them: 1.11 billion, 111.7 million. */
export const starsInWords = (n: number) => n >= 1e9 ? `${+(n / 1e9).toFixed(2)} billion` : `${+(n / 1e6).toFixed(1)} million`;
/** The landing page's line, for the atlas as a whole: every star in Full (the owner's words, 2026-12-27). */
export const whatLine = (c: { measured: number; full: number }) =>
  `${starsInWords(Math.max(c.full, c.measured))} real stars mapped in 3D from the Gaia catalogue.`;

// About from the landing page, also where the map cannot run: the panel above the page, closed by its × or Esc. The map
// takes the panel over when it starts (main.ts sets the × again and drops the class).
function aboutFromLanding(landing: HTMLElement) {
  const info = document.getElementById("info")!, x = info.querySelector<HTMLButtonElement>(".x")!;
  const close = () => { info.classList.add("hidden"); info.classList.remove("early"); };
  landing.querySelector<HTMLAnchorElement>(".about")!.addEventListener("click", (e) => {
    e.preventDefault();
    if (!info.classList.contains("hidden") && info.classList.contains("early")) return close();
    info.classList.add("early"); info.classList.remove("hidden"); info.scrollTop = 0;
    const draw = () => { if (info.classList.contains("early")) drawAbout({ mode: "full", relCut: 1, all: true, redraw: draw }); };
    draw();
  });
  x.onclick = close;
  addEventListener("keydown", (e) => { if (e.key === "Escape" && info.classList.contains("early")) close(); });
}

export async function enter(): Promise<void> {
  const landing = document.getElementById("landing")!;
  aboutFromLanding(landing);
  wireCredits();
  const still = landing.querySelector<HTMLImageElement>("img.sky");
  if (still) sharpen(still);
  // the page says the build's own counts (tiles.json); the line in index.html stands until they come, or if they do not
  void atlasCounts().then((c) => { const what = landing.querySelector(".what"); if (c && what) what.textContent = whatLine(c); });
  const act = landing.querySelector(".act")!;
  const fits = await canRun();
  if (!fits) {
    showVideo(landing);
    const p = document.createElement("p");
    p.className = "nope";
    p.textContent = MESSAGE;
    act.replaceChildren(p);
    return new Promise(() => {}); // the atlas never starts
  }
  if (new URLSearchParams(location.search).has("enter")) { beginLoading(); return; }
  const btn = document.createElement("button");
  btn.className = "enter";
  btn.textContent = "Open map";
  const size = document.createElement("div");
  size.className = "size";
  // the download in binary megabytes, as the 255 the plan states for the whole file; phones are told to use Wi-Fi
  const mb = Math.round(fits * 16 / 2 ** 20);
  size.textContent = fits < STARS_IN_FILE
    ? `${mb} MB download for the brightest ${(fits / 1e6).toFixed(1)} million stars this device can load`
    : `${mb} MB download`;
  if (phoneOrTablet()) size.textContent += ". Wi-Fi recommended.";
  act.replaceChildren(btn, size);
  await new Promise<void>((r) => btn.addEventListener("click", () => r(), { once: true }));
  beginLoading();
}
