// The Stars control under the counts, top right (the 1.4 smoke test, 2026-12-26): Light, Measured and Full as buttons
// over a table of the stars each draws by kind, closed behind a caret at first, and the certainty slider under it,
// which works in every position. The slider is kept across a change of position (a new page) for the tab; Full
// starts at any (main.ts pickAtlas), since below it Full draws what Measured does.
import type { Atlas } from "./tiles";
import { css, esc } from "./smallcard";
import { said } from "./count";
import qh from "./qhist.json";

// the slider's scale, as main.ts has it
const relFromSlider = (s: number) => s <= 90 ? 0.01 * Math.pow(10, s / 90) : 0.1 * Math.pow(31, (s - 90) / 10);
const qFromRel = (rel: number) => Math.max(0, Math.min(255, Math.round((Math.log10(rel) + 3) / 3.5 * 255)));
export const maxQAt = (s: number) => s >= 100 ? 255 : qFromRel(relFromSlider(s));
const Q10 = qFromRel(0.1);

// stars by certainty byte: the Light file, the Measured tree and the Estimated tree, counted from the files on disk
// (scripts/qhist.py): the tiles' index keeps no count by certainty
const cum = (h: ArrayLike<number>) => { const c = new Float64Array(257); for (let q = 0; q < 256; q++) c[q + 1] = c[q] + h[q]; return c; };
const C = { light: cum(qh.light), v: cum(qh.v), e: cum(qh.e) };
/** Light's counts from the file itself, once all of it is in: the page's own stars.bin, whatever build it is. */
export function setLight(h: ArrayLike<number>) { C.light = cum(h); }
const upTo = (c: Float64Array, q: number) => c[Math.max(0, Math.min(255, q)) + 1];
const between = (c: Float64Array, q0: number, q1: number) => q1 < q0 ? 0 : upTo(c, q1) - (q0 > 0 ? upTo(c, q0 - 1) : 0);

/** What a position draws at slider s: by kind of star. The counter's total is the same sum (total), so the two
 *  never disagree. */
export function kinds(a: Atlas, s: number) {
  const mq = maxQAt(s);
  if (a === "light") return { measured: upTo(C.light, Math.min(mq, Q10)), uncertain: between(C.light, Q10 + 1, mq), estimated: 0 };
  return { measured: upTo(C.v, mq), uncertain: 0, estimated: a === "full" ? upTo(C.e, mq) : 0 };
}
export const total = (a: Atlas, s: number) => { const k = kinds(a, s); return k.measured + k.uncertain + k.estimated; };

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
  /** each position's tooltip */
  tips: Record<Atlas, string>;
  /** what a position uses to start, and per flight after */
  open: Record<Atlas, string>;
  flight: Record<Atlas, string>;
  /** everything a position can download: every star and every map. The switch's prompt says it too (the phone smoke
   *  test, 2026-12-28: Full can take 46 GB if you fly everywhere) */
  all: Record<Atlas, string>;
};

const KEY = "mw-stars-slider", OPEN_KEY = "mw-stars-table";
/** The slider's position across a change of position (a new page): kept for this tab. */
export function keptPos(a: Atlas): number | null {
  try { const v = sessionStorage.getItem(KEY); if (v !== null) return Number(v); } catch { /* none */ }
  return a === "light" ? null : 100;
}
export const keep = (s: number) => { try { sessionStorage.setItem(KEY, String(s)); } catch { /* none */ } };

css(`
#starsctl { margin: 10px 0 0 auto; width: 352px; text-align: left; font-size: 13px; line-height: 17px; color: #ddd; background: var(--panel);
  border: 1px solid rgba(255,255,255,0.22); border-radius: 12px; padding: 8px 10px 10px; font-family: Oxanium, sans-serif; white-space: normal; }
#starsctl table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; table-layout: fixed; }
#starsctl col.lab { width: 92px; }
#starsctl th, #starsctl td { padding: 3px 3px; text-align: right; font-weight: 400; white-space: nowrap; }
#starsctl th:first-child, #starsctl td:first-child { text-align: left; color: #9a9a9a; }
#starsctl thead th { padding: 2px 4px 6px; }
#starsctl thead th:first-child { padding-left: 0; } #starsctl thead th:last-child { padding-right: 0; }
#starsctl thead th button.pick { width: 100%; font: inherit; font-size: 12.5px; color: #ddd; background: none; border: 1px solid rgba(255,255,255,0.42); border-radius: 999px;
  padding: 4px 9px 5px; cursor: pointer; }
#starsctl thead th button.pick:hover { color: #fff; border-color: #fff; background: rgba(255,255,255,0.1); }
#starsctl thead th button.pick.on { color: #000; background: #fff; border-color: #fff; font-weight: 600; cursor: default; }
#starsctl .caret { display: inline-flex; align-items: center; gap: 5px; font: inherit; color: #aaa; background: none; border: 0; padding: 0; cursor: pointer; }
#starsctl .caret:hover { color: #fff; }
#starsctl .caret svg { transition: transform 0.15s; flex: none; }
#starsctl.open .caret svg { transform: rotate(90deg); }
#starsctl tbody { display: none; }
#starsctl.open tbody { display: table-row-group; }
#starsctl .col { background: rgba(255,255,255,0.11); color: #fff; }
#starsctl td.zero { color: #555; }
#starsctl tr.first td { border-top: 1px solid rgba(255,255,255,0.18); }
#starsctl tr.sum td { border-top: 1px solid rgba(255,255,255,0.18); }
#starsctl tr.cost td { font-size: 11px; color: #8a8a8a; }
#starsctl tr.cost td.col { color: #ccc; }
#starsctl .row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-top: 8px; }
#starsctl .row b { color: #fff; font-weight: 600; }
#starsctl input[type=range] { display: block; width: 100%; margin: 6px 0 2px; accent-color: #fff; cursor: ew-resize; touch-action: none; }
#starsctl .ends { position: relative; height: 13px; color: #8a8a8a; font-size: 11px; }
#starsctl .ends span { position: absolute; top: 0; }
#starsctl .ask { margin-top: 8px; padding: 8px 9px; border: 1px solid rgba(255,255,255,0.5); border-radius: 8px; color: #fff; }
#starsctl .ask.hidden { display: none; }
#starsctl .ask .acts { display: flex; gap: 8px; justify-content: flex-end; margin-top: 7px; }
#starsctl .ask button { font: inherit; padding: 3px 12px 4px; color: #fff; background: rgba(6,6,6,0.55); border: 1px solid rgba(255,255,255,0.32); border-radius: 999px; cursor: pointer; }
#starsctl .ask button.go { color: #000; border-color: #fff; background: #fff; }
@media (max-width: 700px) { #starsctl { width: min(352px, calc(100vw - 44px)); } }
/* a phone (the owner's pick, 2026-12-28): a chip under the counts, the position and its stars; a tap opens the
   control as a sheet on the bottom edge, as a star's sheet opens */
#starschip { display: none; margin: 8px 0 0 auto; align-items: center; gap: 6px; padding: 5px 11px 6px; font: inherit; font-size: 13px;
  line-height: 17px; color: #fff; background: var(--panel); border: 1px solid rgba(255,255,255,0.32); border-radius: 999px; cursor: pointer;
  text-shadow: none; font-variant-numeric: tabular-nums; }
#starschip svg { flex: none; transform: rotate(90deg); color: #aaa; }
#starschip.on { display: inline-flex; }
#starsctl .top { display: none; }
#starsctl.chipped { display: none; }
#starsctl.chipped.up { display: block; position: fixed; left: 0; right: 0; bottom: 0; width: auto; margin: 0; box-sizing: border-box;
  max-height: 85dvh; overflow-y: auto; padding: 4px 16px max(16px, env(safe-area-inset-bottom)); background: #060606; text-shadow: none;
  border-width: 1px 0 0; border-radius: 14px 14px 0 0; font-size: 14px; line-height: 18px; }
#starsctl.chipped.up .top { display: flex; justify-content: flex-end; margin: 0 -10px 2px 0; }
#starsctl .top .x { font: inherit; font-size: 20px; line-height: 1; padding: 6px 8px; color: var(--dim); background: none; border: 0; cursor: pointer; }
#starsctl .top .x:hover { color: #fff; }
#starsctl.chipped.up thead th button.pick { font-size: 14px; padding: 7px 9px 8px; }
#starsctl.chipped.up .ask button { padding: 6px 14px 7px; }
#starsctl.chipped.up col.lab { width: 62px; }   /* the buttons get the room: Measured touched its border at 100 px (phone smoke test, 2026-12-28) */
@media (min-width: 701px) { #starsctl.chipped.up { left: auto; right: max(12px, env(safe-area-inset-right)); width: 440px; border-width: 1px 1px 0; } }   /* a phone on its side */
body.stars-up #count { z-index: 40; }
`);

/** One control for the slider and the three positions, under the counts at the top right: a table with
 *  the positions across (its headers are the buttons that pick one) and the kinds of star down, the rows behind a
 *  caret, closed at first; the slider under it. Built once: dragging the slider changes only the text round it, never
 *  the slider itself (rebuilding it mid-drag is what stopped a drag in Firefox). */
/** Where the control is a chip and a sheet: a narrow screen, or a phone on its side. */
const PHONE = matchMedia("(max-width: 700px), (max-height: 500px) and (pointer: coarse)");
const chipN = (n: number) => n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(Math.round(n));

export function createCtl(env: CtlEnv) {
  const box = document.createElement("div"); box.id = "starsctl";
  let open = false; try { open = sessionStorage.getItem(OPEN_KEY) === "1"; } catch { /* closed */ }
  box.classList.toggle("open", open);
  const x10 = 90;
  const cells = () => PS.map(() => "<td></td>").join("");
  box.innerHTML = `<div class="top"><button class="x" title="Close (Esc)" aria-label="Close">×</button></div><table><colgroup><col class="lab"><col><col><col></colgroup>
    <thead><tr><th><button class="caret" aria-expanded="${open}" title="Stars by kind"><svg width="9" height="9" viewBox="0 0 10 10"><path d="M3 1.5L7 5 3 8.5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>Stars</button></th>
      ${PS.map((p) => `<th><button class="pick" role="radio" data-a="${p}" data-tip="${esc(env.tips[p])}">${NAMES[p]}</button></th>`).join("")}</tr></thead><tbody>
      <tr data-k="measured" class="first"><td title="Placed by parallax, sure within 10%">Measured</td>${cells()}</tr>
      <tr data-k="uncertain"><td title="Placed by parallax, less sure than 10%">Unsure parallax</td>${cells()}</tr>
      <tr data-k="estimated"><td title="The parallax alone is too uncertain: Bailer-Jones et al. (2021) estimated the distance. The slider goes by how sure the parallax is.">Model-placed</td>${cells()}</tr>
      <tr data-k="all" class="sum"><td>All</td>${cells()}</tr>
      <tr class="cost" data-k="open"><td>To start</td>${PS.map((p) => `<td>${env.open[p]}</td>`).join("")}</tr>
      <tr class="cost" data-k="flight"><td>Per flight</td>${PS.map((p) => `<td>${env.flight[p]}</td>`).join("")}</tr>
      <tr class="cost" data-k="everything"><td title="Every star and every map, if you fly everywhere">Everything</td>${PS.map((p) => `<td>${env.all[p]}</td>`).join("")}</tr>
    </tbody></table>
    <div class="row"><span>Parallax sure within <b class="pct"></b></span><b class="n"></b></div>
    <input type="range" min="0" max="100" step="0.5" aria-label="How sure a parallax must be">
    <div class="ends"><span style="left:0">1%</span><span style="right:${100 - x10}%;margin-right:6px">10%</span><span style="right:0">any</span></div>
    <div class="ask hidden"><p style="margin:0"></p><div class="acts"><button class="no"></button><button class="go">Switch</button></div></div>`;
  const chip = document.createElement("button"); chip.id = "starschip"; chip.setAttribute("aria-haspopup", "dialog");
  document.getElementById("count")!.append(chip, box);
  const inp = box.querySelector<HTMLInputElement>("input")!;
  inp.value = String(env.pos());
  const ask = box.querySelector<HTMLElement>(".ask")!;
  let pending: Atlas | null = null;

  function update() {
    const a = env.atlas(), s = env.pos();
    box.querySelectorAll<HTMLButtonElement>("button.pick").forEach((b) => {
      const on = b.dataset.a === a; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on));
    });
    box.querySelector(".pct")!.textContent = pctOf(s);
    box.querySelector(".n")!.textContent = `${said(total(a, s))} stars`;
    chip.innerHTML = `${NAMES[a]} ${chipN(total(a, s))}<svg width="9" height="9" viewBox="0 0 10 10"><path d="M3 1.5L7 5 3 8.5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
    const ks = PS.map((p) => kinds(p, s));
    box.querySelectorAll<HTMLTableRowElement>("tbody tr").forEach((tr) => {
      const k = tr.dataset.k!;
      tr.querySelectorAll("td").forEach((td, j) => {
        if (j === 0) return;
        td.classList.toggle("col", PS[j - 1] === a);
        if (k === "open" || k === "flight" || k === "everything") return;
        const v = k === "all" ? ks[j - 1].measured + ks[j - 1].uncertain + ks[j - 1].estimated : ks[j - 1][k as "measured"];
        td.textContent = v ? short(v) : "none"; td.classList.toggle("zero", !v);
      });
    });
    ask.classList.toggle("hidden", !pending);
    if (pending) {
      ask.querySelector("p")!.textContent = `${NAMES[pending]}: ${said(total(pending, pending === "full" ? 100 : s))} stars. ${pending === "light" ? `${env.open.light}, read once.` : `Uses about ${env.open[pending]} to start, then ${env.flight[pending]} per flight${env.all[pending] ? `, up to ${env.all[pending]} in all` : ""}.`}`;
      ask.querySelector<HTMLButtonElement>(".no")!.textContent = `Stay on ${NAMES[a]}`;
    }
  }
  box.querySelectorAll<HTMLButtonElement>("button.pick").forEach((b) => b.onclick = () => {
    const p = b.dataset.a as Atlas;
    pending = p === env.atlas() ? null : p; update();
  });
  // the sheet on a phone: open from the chip; closed by its ×, Esc, a tap outside it, and a switch
  const up = (on: boolean) => {
    box.classList.toggle("up", on); document.body.classList.toggle("stars-up", on); chip.setAttribute("aria-expanded", String(on));
    if (!on && pending) { pending = null; update(); }
  };
  const fit = () => { const on = PHONE.matches; box.classList.toggle("chipped", on); chip.classList.toggle("on", on); if (!on) up(false); };
  PHONE.addEventListener("change", fit); fit();
  chip.onclick = () => up(!box.classList.contains("up"));
  box.querySelector<HTMLButtonElement>(".top .x")!.onclick = () => up(false);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && box.classList.contains("up")) { up(false); e.stopImmediatePropagation(); } }, true);
  // a tap outside closes the sheet and goes no further: it does not also pick a star or turn the view
  addEventListener("pointerdown", (e) => {
    if (!box.classList.contains("up") || box.contains(e.target as Node) || chip.contains(e.target as Node)) return;
    up(false); e.stopPropagation(); e.preventDefault();
  }, true);
  ask.querySelector<HTMLButtonElement>(".go")!.onclick = () => { const p = pending; pending = null; update(); if (p) { up(false); keep(env.pos()); env.request(p); update(); } };
  ask.querySelector<HTMLButtonElement>(".no")!.onclick = () => { pending = null; update(); };
  box.querySelector<HTMLButtonElement>(".caret")!.onclick = (e) => {
    open = !open; box.classList.toggle("open", open); (e.currentTarget as HTMLElement).setAttribute("aria-expanded", String(open));
    try { sessionStorage.setItem(OPEN_KEY, open ? "1" : "0"); } catch { /* none */ }
  };
  inp.addEventListener("input", () => { const v = Number(inp.value); env.setPos(v); keep(v); update(); });
  // the canvas's own pointer handlers must not see a drag that starts on the slider
  for (const t of ["pointerdown", "mousedown", "touchstart", "wheel"]) for (const el of [box, chip]) el.addEventListener(t, (e) => e.stopPropagation());
  update();
  return { update, sync: () => { inp.value = String(env.pos()); update(); } };
}
