// The loading bar (#32): real download progress of stars.bin, from Enter until the stars are in and drawn.
// The owner's pick (2026-12-20), a mix of the three takes: the live atlas fills in behind, brightest stars first,
// while one centred line counts the stars arriving with a hairline under it.
// A failed download shows a message and a retry button; the retry picks up where it stopped (HTTP Range).
import { openStars } from "./starcache";
import { local } from "./data";

const slow = new URLSearchParams(location.search).has("slow");

export const STARS_IN_FILE = 16712768; // stars in stars.bin, for the landing page, before meta.json is read

/** #42: how many stars from the start of stars.bin this device holds in one storage binding, keeping one row for the
 *  Sun. Most phones take the whole file; Android phones limited to 128 MiB per binding (most Snapdragon 8 Gen 1 to 3)
 *  take the brightest 8,388,607, a prefix of the same file. ?maxbuf=<bytes> pretends a lower limit, to test this
 *  on a desktop. */
export function starsThatFit(limits: { maxStorageBufferBindingSize: number; maxBufferSize: number }, inFile: number): number {
  const fake = Number(new URLSearchParams(location.search).get("maxbuf"));
  const bytes = Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize, fake > 0 ? fake : Infinity);
  return Math.max(0, Math.min(inFile, Math.floor(bytes / 16) - 1));
}
const el = (tag: string, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const millions = (n: number) => (n / 1e6).toFixed(1);
// the stars in all: 1.11 billion, not 1112.4 million
const inAll = (n: number) => n >= 1e9 ? `${+(n / 1e9).toFixed(2)} billion` : `${millions(n)} million`;

type Bar = { progress(bytes: number, total: number): void; done(): void; of(stars: number): void; lead(bytes: number, total: number, then: number): void };
let bar: Bar | null = null;

function landingGone(landing: HTMLElement) {
  landing.classList.add("gone");
  landing.addEventListener("transitionend", () => landing.remove(), { once: true });
}

/** The view this page opened on stays in sight while a change of position fills in (the owner, 2026-12-26): a page
 *  opened by the atlas switch (html.switching, index.html) never shows the landing page, and the controls stay. A
 *  still of the view it left (#still) is drawn behind the bar until the stars are in. */
const switching = () => document.documentElement.classList.contains("switching");

function counter(landing: HTMLElement | null, stay = switching()): Bar {
  if (!stay) document.documentElement.classList.add("filling");
  if (landing) { if (stay) landing.remove(); else landingGone(landing); }
  const box = el("div"), count = el("div", "n", "0 stars"), line = el("div", "line"), fill = el("i");
  let all: number | null = null, inNow = 0;
  // the line says the stars in of all the stars: the counter's total (stars-control.ts), never more in than in all;
  // "0 of 111.7 million stars" from the start (the phone smoke test, 2026-12-28)
  const say = () => {
    const n = all === null ? inNow : Math.min(inNow, all);
    const now = n > 0 ? `${millions(n)} million` : "0";
    count.textContent = all === null ? (n > 0 ? `${now} stars` : "0 stars") : `${now} of ${inAll(all)} stars`;
  };
  // the hairline is the bytes in of the bytes the atlas waits for: the files read before the stars (lead: the tiles'
  // indexes, ten seconds on mobile data) and the stars it opens on, so it moves from the first byte
  let lead = 0, leadOf = 0, b = 0, of = 0;
  const draw = () => { const t = leadOf + of; fill.style.width = `${t > 0 ? (100 * Math.min(1, (lead + b) / t)).toFixed(2) : 0}%`; };
  box.id = "fill";
  line.append(fill);
  box.append(count, line);
  document.body.append(box);
  return {
    progress(bytes, total) {
      b = bytes; of = total; draw();
      inNow = bytes / 16; say();
    },
    lead(bytes, total, then) { lead = bytes; leadOf = total; if (!of) of = then; draw(); },
    // #100: with the tiles the line says of how many stars in all (the counter's in all, #119); it fills toward the
    // stars the atlas opens on
    of(stars) { all = stars; say(); },
    done() {
      document.documentElement.classList.remove("filling");
      box.classList.add("gone");
      box.addEventListener("transitionend", () => box.remove(), { once: true });
      const still = document.getElementById("still");
      if (still) { still.classList.add("gone"); setTimeout(() => still.remove(), 600); }   // after its fade, if it showed
    },
  };
}

/** The same bar for a change of position within this page (Measured to Full): counts toward the stars the atlas opens
 *  on, of all the stars now shown, and gives way once they are in. */
export function switchBar(all: number) {
  const b = counter(null, true);
  b.of(all);
  let over = false;
  return {
    progress(stars: number, of: number) {
      if (over || of <= 0) return;
      b.progress(stars * 16, of * 16);
      if (stars >= of) { over = true; requestAnimationFrame(() => requestAnimationFrame(() => b.done())); }
    },
    /** Gone at once: the page is leaving, or another change came first. */
    cancel() { if (!over) { over = true; b.done(); } },
    get over() { return over; },
  };
}

/** The bar's stars in all: the counter's total for the position at the slider, so the two say the same. */
export function barOf(stars: number) { bar?.of(stars); }
/** Bytes of the files read before the stars (the tiles' indexes), counted on the bar's hairline; then: the bytes of
 *  the stars to come, until their own count says. */
export function barLead(bytes: number, total: number, then: number) { bar?.lead(bytes, total, then); }

/** Swap the Enter button for the chosen bar, at 0. Called on Enter, before the atlas has started. */
export function beginLoading() {
  if (bar) return;
  const landing = document.getElementById("landing")!;
  bar = counter(landing);
}

function failed(): Promise<void> {
  const box = el("div"), btn = el("button", "", "Try again");
  box.id = "failed";
  box.append(el("p", "", "Download stopped. Check the connection."), btn);
  document.body.append(box);
  return new Promise((r) => btn.addEventListener("click", () => { box.remove(); r(); }, { once: true }));
}

// counted by the server as a visitor who got into the atlas: WebGPU is running on their machine (#26)
let entered = false;
function beacon() {
  if (entered) return;
  entered = true;
  try { navigator.sendBeacon("/api/enter"); } catch { /* counting is best effort */ }
}

/** #72: the atlas opens once the brightest 8,388,607 stars are in, the same prefix a 128 MiB phone holds; the rest
 *  streams in behind, drawn as it arrives. */
export const FIRST_VIEW_STARS = 8388607;

// the page is going (another position, a reload): a stream the browser stops then has not failed. pagehide only, never
// unload or beforeunload, which would keep the page out of the back/forward cache; and back from that cache (pageshow)
// the stream starts again from where it was
let leaving = false;
addEventListener("pagehide", () => { leaving = true; });
addEventListener("pageshow", () => { leaving = false; });
/** Stream stars.bin into onData in whole 16-byte records, in order, showing progress; retries on failure.
 *  total is what this device holds; whole the file's size. A device that holds only a prefix asks for just that
 *  prefix (HTTP Range) and skips Cache Storage, which cannot keep a partial response. The loading bar counts up to
 *  the first view (FIRST_VIEW_STARS) and then gives way; past it a failure retries quietly before asking. */
export async function loadStars(name: string, url: string, total: number, onData: (records: Uint8Array, offset: number) => void, whole = total) {
  const part = total < whole, first = Math.min(total, FIRST_VIEW_STARS * 16);
  let opened = false, quiet = 0;
  const open = () => {
    if (opened) return;
    opened = true;
    bar!.progress(first, first);
    document.getElementById("loading")?.classList.add("hidden");
    requestAnimationFrame(() => requestAnimationFrame(() => bar!.done())); // after the first frame with these stars
  };
  beginLoading();
  requestAnimationFrame(() => requestAnimationFrame(beacon)); // the device is up and the frame loop is starting
  let off = 0, shown = 0, queued = false;
  const show = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; if (!opened && off !== shown) { shown = off; bar!.progress(Math.min(off, first), first); } });
  };
  bar!.progress(0, first);
  for (;;) {
    try {
      // #29: the first try goes through Cache Storage (a returning visitor revalidates, downloads nothing); a retry resumes
      // ?slow: preview the bar as a first-time visitor on a slower line sees it (no cache, about 20 MB/s)
      const res = part ? await fetch(url, { headers: { Range: `bytes=${off}-${total - 1}` }, cache: "no-store" })
        : off ? await fetch(url, { headers: { Range: `bytes=${off}-` } }) : slow ? await fetch(url, { cache: "no-store" }) : await openStars(url);
      if (!res.ok || !res.body) throw new Error(`${url}: HTTP ${res.status}`);
      let skip = res.status === 206 ? 0 : off; // the server sent the whole file again: read past what is in
      const reader = res.body.getReader();
      let carry = new Uint8Array(0);
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        let chunk = value;
        if (skip) { const k = Math.min(skip, chunk.length); chunk = chunk.subarray(k); skip -= k; }
        if (carry.length) { const c = new Uint8Array(carry.length + chunk.length); c.set(carry); c.set(chunk, carry.length); chunk = c; }
        if (chunk.length > total - off) chunk = chunk.subarray(0, total - off); // never past what the device holds
        const usable = chunk.length - (chunk.length % 16);
        if (usable) { onData(chunk.subarray(0, usable), off); off += usable; show(); if (off >= first) open(); }
        if (slow && usable) await new Promise((r) => setTimeout(r, usable / 20e3));
        carry = chunk.slice(usable);
        if (off >= total) { reader.cancel().catch(() => {}); break; }
      }
      if (off < total) throw new Error(`${url}: ended at ${off} of ${total} bytes`);
      break;
    } catch (e) {
      // the page is going: the browser stopped the stream, nothing failed. Back from the cache, it goes on
      if (leaving) { await new Promise((r) => addEventListener("pageshow", r, { once: true })); continue; }
      console.error(e);
      if (url !== local(name)) { url = local(name); continue; } // the CDN failed: this site's copy, from where it was
      // the atlas is open: try again behind it a few times before asking
      if (opened && quiet < 5) { quiet++; await new Promise((r) => setTimeout(r, 3000 * quiet)); continue; }
      quiet = 0;
      await failed();
    }
  }
  open();
}

/** #100: the same bar for the tiles (?stars=tiles), counted in stars: progress(stars in, of) toward the stars the atlas
 *  opens on (the first of the cut, tiles.ts); open() once they are in; ask() shows the retry button and waits for it. */
export function tilesBar(all: number) {
  let opened = false;
  beginLoading();
  bar!.of(all);
  requestAnimationFrame(() => requestAnimationFrame(beacon));
  return {
    progress(stars: number, of: number) { if (!opened && of > 0) bar!.progress(stars * 16, of * 16); },
    open() {
      if (opened) return;
      opened = true;
      document.getElementById("loading")?.classList.add("hidden");
      requestAnimationFrame(() => requestAnimationFrame(() => bar!.done()));
    },
    ask: failed,
  };
}
