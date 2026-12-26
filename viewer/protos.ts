// Prototypes for 1.4's smoke test (2026-12-26), on branch prototype/picks-1.4. Rough, not for merging. All on, no switch:
//   the certainty slider and Light/Measured/Full as one control, under the counts (the owner's pick, take C)
//   the distance meter: Measure in the dock, or L
//   the smaller star card, for today's stars and the tile stars alike
import type { Atlas } from "./tiles";
import qh from "./qhist.json";

// the slider's scale, as main.ts has it
const relFromSlider = (s: number) => s <= 90 ? 0.01 * Math.pow(10, s / 90) : 0.1 * Math.pow(31, (s - 90) / 10);
const qFromRel = (rel: number) => Math.max(0, Math.min(255, Math.round((Math.log10(rel) + 3) / 3.5 * 255)));
export const maxQAt = (s: number) => s >= 100 ? 255 : qFromRel(relFromSlider(s));
const Q10 = qFromRel(0.1);

// stars by certainty byte: the Light file, the Measured tree and the Estimated tree, counted from the files on disk
// (scripts/qhist.py): the tiles' index keeps no count by certainty
const H = { light: Float64Array.from(qh.light), v: Float64Array.from(qh.v), e: Float64Array.from(qh.e) };
const cum = (h: Float64Array) => { const c = new Float64Array(257); for (let q = 0; q < 256; q++) c[q + 1] = c[q] + h[q]; return c; };
const C = { light: cum(H.light), v: cum(H.v), e: cum(H.e) };
const upTo = (c: Float64Array, q: number) => c[Math.max(0, Math.min(255, q)) + 1];
const between = (c: Float64Array, q0: number, q1: number) => q1 < q0 ? 0 : upTo(c, q1) - (q0 > 0 ? upTo(c, q0 - 1) : 0);

/** What a position draws at slider s: by kind of star. */
export function kinds(a: Atlas, s: number) {
  const mq = maxQAt(s);
  if (a === "light") return { measured: upTo(C.light, Math.min(mq, Q10)), uncertain: between(C.light, Q10 + 1, mq), estimated: 0 };
  return { measured: upTo(C.v, mq), uncertain: 0, estimated: a === "full" ? upTo(C.e, mq) : 0 };
}
export const total = (a: Atlas, s: number) => { const k = kinds(a, s); return k.measured + k.uncertain + k.estimated; };

const said = (n: number) => n >= 1e9 ? `${(n / 1e9).toFixed(2)} billion` : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)} million` : n >= 1e3 ? `${Math.round(n / 1e3)} thousand` : String(Math.round(n));
const short = (n: number) => n >= 1e9 ? `${(n / 1e9).toFixed(2)} B` : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : n > 0 ? String(Math.round(n)) : "none";
const pctOf = (s: number) => { if (s >= 100) return "any"; const p = relFromSlider(s) * 100; return `${p < 2 ? p.toFixed(1) : Math.round(p)}%`; };
const NAMES: Record<Atlas, string> = { light: "Light", measured: "Measured", full: "Full" };
const PS: Atlas[] = ["light", "measured", "full"];

export type CtlEnv = {
  atlas: () => Atlas;
  /** go to a position: a new page except Measured to Full */
  request: (a: Atlas) => void;
  pos: () => number;
  setPos: (s: number) => void;
  /** what a position costs to open, and each flight after */
  open: Record<Atlas, string>;
  flight: Record<Atlas, string>;
};

const KEY = "proto-cert", OPEN_KEY = "proto-table";
/** The slider's position across a change of position (a new page): kept for this tab. */
export function keptPos(a: Atlas): number | null {
  try { const v = sessionStorage.getItem(KEY); if (v !== null) return Number(v); } catch { /* none */ }
  return a === "light" ? null : 100;
}
const keep = (s: number) => { try { sessionStorage.setItem(KEY, String(s)); } catch { /* none */ } };

export function css(text: string) { const el = document.createElement("style"); el.textContent = text; document.head.append(el); }

css(`
#pctl { margin: 10px 0 0 auto; width: 310px; text-align: left; font-size: 13px; line-height: 17px; color: #ddd; background: rgba(6,6,6,0.6);
  border: 1px solid rgba(255,255,255,0.22); border-radius: 12px; padding: 10px 12px 10px; font-family: Oxanium, sans-serif; white-space: normal; }
#pctl .seg { display: flex; gap: 6px; }
#pctl .seg button { flex: 1; font: inherit; color: #ddd; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.4); border-radius: 8px;
  padding: 5px 0 6px; cursor: pointer; line-height: 15px; }
#pctl .seg button small { display: block; font-size: 10.5px; color: #8a8a8a; margin-top: 1px; }
#pctl .seg button:hover { color: #fff; border-color: #fff; background: rgba(255,255,255,0.1); }
#pctl .seg button.on { color: #000; background: #fff; border-color: #fff; cursor: default; font-weight: 600; }
#pctl .seg button.on small { color: #333; font-weight: 400; }
#pctl .row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-top: 10px; }
#pctl .row b { color: #fff; font-weight: 600; }
#pctl .ends { position: relative; height: 13px; color: #8a8a8a; font-size: 11px; }
#pctl .ends span { position: absolute; top: 0; }
#pctl input[type=range] { display: block; width: 100%; margin: 6px 0 2px; accent-color: #fff; cursor: ew-resize; touch-action: none; }
#pctl .caret { display: flex; align-items: center; gap: 6px; font: inherit; color: #aaa; background: none; border: 0; padding: 6px 0 0; cursor: pointer; }
#pctl .caret:hover { color: #fff; }
#pctl .caret svg { transition: transform 0.15s; }
#pctl.open .caret svg { transform: rotate(90deg); }
#pctl table { display: none; width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; margin-top: 6px; }
#pctl.open table { display: table; }
#pctl th, #pctl td { padding: 3px 4px; text-align: right; font-weight: 400; white-space: nowrap; }
#pctl th:first-child, #pctl td:first-child { text-align: left; color: #9a9a9a; }
#pctl thead th { color: #9a9a9a; border-bottom: 1px solid rgba(255,255,255,0.18); }
#pctl .col { background: rgba(255,255,255,0.11); color: #fff; }
#pctl thead th.col { color: #fff; }
#pctl td.zero { color: #555; }
#pctl tr.sum td { border-top: 1px solid rgba(255,255,255,0.18); }
#pctl tr.cost td { font-size: 11px; color: #8a8a8a; }
#pctl tr.cost td.col { color: #ccc; }
#pctl .ask { margin-top: 8px; padding: 8px 9px; border: 1px solid rgba(255,255,255,0.5); border-radius: 8px; color: #fff; }
#pctl .ask.hidden { display: none; }
#pctl .ask .acts { display: flex; gap: 8px; justify-content: flex-end; margin-top: 7px; }
#pctl .ask button { font: inherit; padding: 3px 12px 4px; color: #fff; background: rgba(6,6,6,0.55); border: 1px solid rgba(255,255,255,0.32); border-radius: 999px; cursor: pointer; }
#pctl .ask button.go { color: #000; border-color: #fff; background: #fff; }
@media (max-width: 700px) { #pctl { width: min(310px, calc(100vw - 44px)); } }
`);

/** One control for the slider and the three positions, under the counts at the top right: the three as buttons, the
 *  slider, and behind a caret a table of what each position draws at the slider's setting, by kind of star. Built
 *  once: dragging the slider changes only the text round it, never the slider itself (rebuilding it mid-drag is what
 *  stopped a drag in Firefox). */
export function createCtl(env: CtlEnv) {
  const pill = document.querySelector<HTMLElement>("#count .ct-atlas"); if (pill) pill.style.display = "none";
  const old = document.getElementById("certainty"); if (old) old.style.display = "none";   // the menu's slider: this one instead
  const box = document.createElement("div"); box.id = "pctl";
  let open = false; try { open = sessionStorage.getItem(OPEN_KEY) === "1"; } catch { /* closed */ }
  box.classList.toggle("open", open);
  const x10 = 90;
  box.innerHTML = `<div class="seg" role="radiogroup" aria-label="Stars">${PS.map((p) => `<button role="radio" data-a="${p}">${NAMES[p]}<small></small></button>`).join("")}</div>
    <div class="row"><span>Distance sure within <b class="pct"></b></span><b class="n"></b></div>
    <input type="range" min="0" max="100" step="0.5" aria-label="How sure a star's distance must be">
    <div class="ends"><span style="left:0">1%</span><span style="right:${100 - x10}%;margin-right:6px">10%</span><span style="right:0">any</span></div>
    <button class="caret" aria-expanded="${open}"><svg width="9" height="9" viewBox="0 0 10 10"><path d="M3 1.5L7 5 3 8.5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>Stars by kind</button>
    <table><thead><tr><th></th>${PS.map((p) => `<th data-a="${p}">${NAMES[p]}</th>`).join("")}</tr></thead><tbody>
      <tr data-k="measured"><td title="Placed by their own parallax, sure within 10%">Measured</td>${PS.map(() => "<td></td>").join("")}</tr>
      <tr data-k="uncertain"><td title="Placed by their own parallax, which is less sure than 10%">Unsure parallax</td>${PS.map(() => "<td></td>").join("")}</tr>
      <tr data-k="estimated"><td title="The parallax alone is too unsure: placed by Bailer-Jones et al. 2021's estimate. The slider goes by how sure the parallax is.">Model-placed</td>${PS.map(() => "<td></td>").join("")}</tr>
      <tr data-k="all" class="sum"><td>All</td>${PS.map(() => "<td></td>").join("")}</tr>
      <tr class="cost" data-k="open"><td>To open</td>${PS.map((p) => `<td>${env.open[p]}</td>`).join("")}</tr>
      <tr class="cost" data-k="flight"><td>Each flight</td>${PS.map((p) => `<td>${env.flight[p]}</td>`).join("")}</tr>
    </tbody></table>
    <div class="ask hidden"><p style="margin:0"></p><div class="acts"><button class="no"></button><button class="go">Switch</button></div></div>`;
  document.getElementById("count")!.append(box);
  const inp = box.querySelector<HTMLInputElement>("input")!;
  inp.value = String(env.pos());
  const ask = box.querySelector<HTMLElement>(".ask")!;
  let pending: Atlas | null = null;

  function update() {
    const a = env.atlas(), s = env.pos();
    box.querySelectorAll<HTMLButtonElement>(".seg button").forEach((b) => {
      const p = b.dataset.a as Atlas, on = p === a;
      b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on));
      b.querySelector("small")!.textContent = `${short(total(p, s))}, ${p === "light" ? env.open.light : "streamed"}`;
    });
    box.querySelector(".pct")!.textContent = pctOf(s);
    box.querySelector(".n")!.textContent = `${said(total(a, s))} stars`;
    const ks = PS.map((p) => kinds(p, s));
    box.querySelectorAll<HTMLTableRowElement>("tbody tr").forEach((tr) => {
      const k = tr.dataset.k!;
      tr.querySelectorAll("td").forEach((td, j) => {
        if (j === 0) return;
        const p = PS[j - 1];
        td.classList.toggle("col", p === a);
        if (k === "open" || k === "flight") return;
        const v = k === "all" ? ks[j - 1].measured + ks[j - 1].uncertain + ks[j - 1].estimated : ks[j - 1][k as "measured"];
        td.textContent = v ? short(v) : "none"; td.classList.toggle("zero", !v);
      });
    });
    box.querySelectorAll<HTMLElement>("thead th[data-a]").forEach((th) => th.classList.toggle("col", th.dataset.a === a));
    ask.classList.toggle("hidden", !pending);
    if (pending) {
      ask.querySelector("p")!.textContent = `${NAMES[pending]}: ${said(total(pending, s))} stars. ${env.open[pending] === env.open.light ? `${env.open.light}, read once.` : `Streams about ${env.open[pending]} as it opens, then ${env.flight[pending]} for each flight.`}`;
      ask.querySelector<HTMLButtonElement>(".no")!.textContent = `Stay on ${NAMES[a]}`;
    }
  }
  box.querySelectorAll<HTMLButtonElement>(".seg button").forEach((b) => b.onclick = () => {
    const p = b.dataset.a as Atlas;
    pending = p === env.atlas() ? null : p; update();
  });
  ask.querySelector<HTMLButtonElement>(".go")!.onclick = () => { const p = pending; pending = null; update(); if (p) { keep(env.pos()); env.request(p); update(); } };
  ask.querySelector<HTMLButtonElement>(".no")!.onclick = () => { pending = null; update(); };
  box.querySelector<HTMLButtonElement>(".caret")!.onclick = (e) => {
    open = !open; box.classList.toggle("open", open); (e.currentTarget as HTMLElement).setAttribute("aria-expanded", String(open));
    try { sessionStorage.setItem(OPEN_KEY, open ? "1" : "0"); } catch { /* none */ }
  };
  inp.addEventListener("input", () => { const v = Number(inp.value); env.setPos(v); keep(v); update(); });
  // the canvas's own pointer handlers must not see a drag that starts on the slider
  for (const t of ["pointerdown", "mousedown", "touchstart", "wheel"]) box.addEventListener(t, (e) => e.stopPropagation());
  update();
  return { update, sync: () => { inp.value = String(env.pos()); update(); } };
}

// ---------- the distance meter ----------
export type MeterStar = { row: number; name: string; pos: [number, number, number]; near: number; d: number; far: number };
type V3 = [number, number, number];
const PC_LY = 3.2615637771674333;

/** The straight-line distance between two stars, and its range when each lies anywhere in its own distance range
 *  along its line of sight. The distance is convex in the two distances, so the far end is at a corner of the box;
 *  the near end is at the box's least point, on an edge or inside it. */
export function separation(A: MeterStar, B: MeterStar) {
  const unit = (p: V3, d: number): V3 => d > 0 ? [p[0] / d, p[1] / d, p[2] / d] : [0, 0, 0];
  const dA = Math.hypot(...A.pos), dB = Math.hypot(...B.pos);
  const u = unit(A.pos, dA), v = unit(B.pos, dB), c = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const sep = (a: number, b: number) => Math.sqrt(Math.max(0, a * a + b * b - 2 * a * b * c));
  const d = sep(dA, dB);
  const a0 = A.near, a1 = A.far, b0 = B.near, b1 = B.far;
  const open = !Number.isFinite(a1) || !Number.isFinite(b1);
  const corners = [[a0, b0], [a0, b1], [a1, b0], [a1, b1]].filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  const far = open ? Infinity : Math.max(...corners.map(([x, y]) => sep(x, y)));
  // least: on each edge the best a for a fixed b is b·c (and back), clamped; inside, only where both lines meet (c = 1)
  const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
  const cand: number[] = corners.map(([x, y]) => sep(x, y));
  for (const b of [b0, b1]) if (Number.isFinite(b)) cand.push(sep(clamp(b * c, a0, a1), b));
  for (const a of [a0, a1]) if (Number.isFinite(a)) cand.push(sep(a, clamp(a * c, b0, b1)));
  if (c > 0.999999) { const lo = Math.max(a0, b0), hi = Math.min(a1, b1); if (lo <= hi) cand.push(0); }
  return { d, near: Math.min(...cand), far };
}

css(`
#meterbtn.on { color: #fff; background: rgba(255,255,255,0.13); }
#meter { position: fixed; left: 50%; top: max(18px, env(safe-area-inset-top)); transform: translateX(-50%); z-index: 30; min-width: 280px; max-width: 460px;
  font-family: Oxanium, sans-serif; font-size: 13px; line-height: 18px; color: #ddd; background: rgba(6,6,6,0.72); border: 1px solid rgba(255,255,255,0.32);
  border-radius: 12px; padding: 9px 36px 10px 14px; }
#meter.hidden { display: none; }
#meter .x { position: absolute; right: 6px; top: 4px; border: 0; background: none; color: #999; font-size: 17px; cursor: pointer; padding: 0 6px; }
#meter .x:hover { color: #fff; }
#meter .ab { display: grid; grid-template-columns: auto 1fr; gap: 1px 8px; }
#meter .ab span:nth-child(odd) { color: #888; }
#meter .ab .now { color: #fff; }
#meter .d { font-size: 22px; line-height: 28px; color: #fff; margin-top: 6px; }
#meter .r { color: #aaa; }
#meter .acts { margin-top: 7px; display: flex; gap: 8px; }
#meter .acts button { font: inherit; font-size: 12px; padding: 2px 10px 3px; color: #fff; background: none; border: 1px solid rgba(255,255,255,0.32); border-radius: 999px; cursor: pointer; }
#meter .acts button:hover { border-color: rgba(255,255,255,0.7); }
body.metering canvas { cursor: crosshair; }
@media (max-width: 700px) { #meter { left: 8px; right: 8px; transform: none; min-width: 0; max-width: none; background: #060606; top: max(8px, env(safe-area-inset-top)); } }
`);

const lyStr = (pc: number) => {
  if (!Number.isFinite(pc)) return "no far limit";
  const ly = pc * PC_LY;
  if (ly < 0.1) return `${(pc * 206265).toLocaleString("en", { maximumSignificantDigits: 3 })} AU`;
  return `${ly.toLocaleString("en", { maximumSignificantDigits: ly < 10 ? 3 : ly < 1000 ? 3 : 4, maximumFractionDigits: ly < 10 ? 2 : 0 })} ly`;
};

/** The meter: on, it takes the next star picked (by click, search or a view's list) as A, the one after as B, and shows
 *  the distance between them; a third pick starts over from it as A. Off by its ×, Esc or the button again. */
export function createMeter(env: { dock: HTMLElement; deselect: () => void; frame: (a: V3, b: V3) => void; current: () => MeterStar | null }) {
  const btn = document.createElement("button");
  btn.id = "meterbtn"; btn.className = "dbtn"; btn.title = "Distance meter (L)";
  btn.innerHTML = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M3 16.5L16.5 3l4.5 4.5L7.5 21z"/><path d="M7 12.5l2 2M10 9.5l1.5 1.5M13 6.5l2 2M5.5 15l1.2 1.2"/></svg><span>Measure</span>`;
  env.dock.insertBefore(btn, document.getElementById("menubtn"));
  const el = document.createElement("div"); el.id = "meter"; el.className = "hidden"; document.body.append(el);
  let on = false, A: MeterStar | null = null, B: MeterStar | null = null;
  const render = () => {
    btn.classList.toggle("on", on); el.classList.toggle("hidden", !on); document.body.classList.toggle("metering", on);
    if (!on) return;
    const line = (k: string, s: MeterStar | null, now: boolean) => `<span>${k}</span><span class="${now ? "now" : ""}">${s ? esc(s.name) : now ? "click a star, or search for one" : ""}</span>`;
    let res = "";
    if (A && B) {
      const r = separation(A, B);
      res = `<div class="d">${lyStr(r.d)}</div><div class="r">${lyStr(r.near)} to ${lyStr(r.far)}, from both stars' distance ranges</div>
        <div class="acts"><button class="both">Show both</button><button class="swap">New B</button><button class="again">Start over</button></div>`;
    }
    el.innerHTML = `<button class="x" title="Close (Esc)">×</button><div class="ab">${line("A", A, !A)}${line("B", B, !!A && !B)}</div>${res}`;
    el.querySelector<HTMLButtonElement>(".x")!.onclick = () => set(false);
    el.querySelector<HTMLButtonElement>(".both")?.addEventListener("click", frame);
    el.querySelector<HTMLButtonElement>(".swap")?.addEventListener("click", () => { B = null; env.deselect(); render(); });
    el.querySelector<HTMLButtonElement>(".again")?.addEventListener("click", () => { A = B = null; env.deselect(); render(); });
  };
  // both stars in the view: from the side of the line between them, far enough back to see the whole line
  const frame = () => {
    if (!A || !B) return;
    env.frame(A.pos, B.pos);
  };
  // on with a star picked: that star is A, and it asks for B
  const set = (v: boolean) => { on = v; A = B = null; if (v) A = env.current(); render(); };
  btn.onclick = () => set(!on);
  addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    if (e.key === "l" && !e.metaKey && !e.ctrlKey && !e.altKey) set(!on);
    else if (e.key === "Escape" && on) { e.stopImmediatePropagation(); set(false); }
  }, true);
  return {
    active: () => on,
    /** a star was picked and its record read */
    picked(s: MeterStar) {
      if (!on) return;
      if (A && A.row === s.row) return;
      if (B && B.row === s.row) return;
      if (!A) A = s; else if (!B) { B = s; setTimeout(frame, 0); } else { A = s; B = null; }
      render();
    },
    /** what to draw: the two stars and the line between them, with the distance at its middle */
    ends: (): { A: MeterStar | null; B: MeterStar | null; text: string } => ({ A: on ? A : null, B: on ? B : null, text: A && B ? lyStr(separation(A, B).d) : "" }),
  };
}
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

css(`
#tag { min-width: 236px; }
#tag .pc-also { margin-top: 0; }
#tag .pc-d { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; margin-top: 5px; }
#tag .pc-d .big { font-size: 18px; line-height: 22px; color: #fff; }
#tag .pc-d .kind { font-size: 12px; color: #b0b0b0; cursor: default; }
#tag .pc-d .kind.est { color: var(--ink); }
#tag .pc-range { display: flex; align-items: center; gap: 7px; font-size: 11px; color: #8a8a8a; margin: 4px 0 2px; cursor: default; }
#tag .pc-range svg { flex: 1; height: 9px; min-width: 60px; }
#tag .pc-facts { display: flex; justify-content: space-between; gap: 10px; margin-top: 7px; font-size: 12.5px; color: #e4e4e4; }
#tag .pc-facts div { cursor: default; white-space: nowrap; }
#tag .pc-facts span { display: block; font-size: 10.5px; line-height: 13px; color: #7c7c7c; }
#tag .tagbtns { margin-top: 8px; }
#tag a.rec { font-size: 12px; padding: 2px 8px; border: 1px solid var(--line); border-radius: 999px; text-decoration: none; color: #ddd; display: inline-flex; align-items: center; }
/* the dock in two rows: the views below, everything else above (owner, 2026-12-26) */
@media (min-width: 701px) {
  #dock { flex-wrap: wrap; justify-content: center; width: min(720px, calc(100vw - 32px)); row-gap: 4px; }
  #dock .sep { display: none; }
  #search { order: 1; margin-right: 8px; }
  #placesbtn { order: 2; } #mapsbtn { order: 3; } #meterbtn { order: 4; } #menubtn { order: 5; }
  #views { order: 10; flex-basis: 100%; justify-content: center; border-top: 1px solid var(--line); padding-top: 6px; }
  #dock .dbtn { flex-direction: row; gap: 6px; padding: 6px 10px; }
}
@media (max-width: 700px) { #meterbtn { order: 4; } #menubtn { order: 5; } }
`);
