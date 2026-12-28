// The distance meter (the 1.4 smoke test, 2026-12-26): Measure in the dock, or L. It takes the star selected as A and
// the next star picked as B, and shows the distance between them with its range from the distance ranges of both.
// Anything else with a place works as an end too (round 7, 2026-12-27): the galactic centre and the other black holes,
// the planets and the Moon, clusters, nebulae, galaxies. It is a point where the camera flies to it, with no range.
import { css, esc } from "./smallcard";

// key: set for an object (not a star), which is the same object by its key alone: the Moon is within a thousandth of a
// parsec of the Earth
export type MeterStar = { row: number; name: string; pos: [number, number, number]; near: number; d: number; far: number; key?: string };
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


// km inside a hundredth of an AU (the Earth to the Moon), AU inside a tenth of a light-year, millions of light-years
// past a million (the Local Group)
const AU_KM = 149597870.7;
export const lyStr = (pc: number) => {
  if (!Number.isFinite(pc)) return "no far limit";
  const ly = pc * PC_LY, au = pc * 206264.806;
  if (au < 0.01) return `${(au * AU_KM).toLocaleString("en", { maximumSignificantDigits: 3 })} km`;
  if (ly < 0.1) return `${au.toLocaleString("en", { maximumSignificantDigits: 3 })} AU`;
  if (ly >= 1e6) return `${(ly / 1e6).toLocaleString("en", { maximumSignificantDigits: 3 })} million ly`;
  return `${ly.toLocaleString("en", { maximumSignificantDigits: ly < 10 ? 3 : ly < 1000 ? 3 : 4, maximumFractionDigits: ly < 10 ? 2 : 0 })} ly`;
};
// what the range comes from: both ends' distance ranges, one end's (the other is an object, or the Sun), or none
const ranged = (s: MeterStar) => !s.key && s.far > s.near;
function rangeFrom(A: MeterStar, B: MeterStar) {
  const a = ranged(A), b = ranged(B);
  return a && b ? "from the distance ranges of both stars" : a || b ? `from the distance range of ${esc((a ? A : B).name)}` : "";
}

/** The meter: on, it takes the next star picked (by click, search or a view's list) as A, the one after as B, and shows
 *  the distance between them; a third pick starts over from it as A. Off by its ×, Esc or the button again. */
export function createMeter(env: { dock: HTMLElement; deselect: () => void; frame: (a: V3, b: V3) => void; current: () => MeterStar | null }) {
  const btn = document.createElement("button");
  btn.id = "meterbtn"; btn.className = "dbtn"; btn.title = "Distance meter (L)";
  btn.innerHTML = `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M3 16.5L16.5 3l4.5 4.5L7.5 21z"/><path d="M7 12.5l2 2M10 9.5l1.5 1.5M13 6.5l2 2M5.5 15l1.2 1.2"/></svg><span>Measure</span>`;
  env.dock.insertBefore(btn, document.getElementById("menubtn"));
  const el = document.createElement("div"); el.id = "meter"; el.className = "hidden"; document.body.append(el);
  let on = false, A: MeterStar | null = null, B: MeterStar | null = null;
  // kept for the tab, so a change of position (a new page, or Measured to Full in this one) keeps the measurement
  const KEY = "mw-meter";
  try { const k = JSON.parse(sessionStorage.getItem(KEY) ?? "null"); if (k) ({ on, A, B } = k); } catch { /* none kept */ }
  const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ on, A, B })); } catch { /* not kept */ } };
  // the same star, in this position or another (its row differs between them): within a thousandth of a parsec.
  // An object is the same by its key
  const same = (s: MeterStar, t: MeterStar | null) => !!t && (s.key || t.key ? s.key === t.key
    : Math.hypot(s.pos[0] - t.pos[0], s.pos[1] - t.pos[1], s.pos[2] - t.pos[2]) < 1e-3);
  const render = () => {
    keep();
    btn.classList.toggle("on", on); el.classList.toggle("hidden", !on); document.body.classList.toggle("metering", on);
    if (!on) return;
    const line = (k: string, s: MeterStar | null, now: boolean) => `<span>${k}</span><span class="${now ? "now" : ""}">${s ? esc(s.name) : now ? "click a star or object, or search for one" : ""}</span>`;
    let res = "";
    if (A && B) {
      const r = separation(A, B);
      // no range line where there is none, or where it rounds to the distance itself
      const from = lyStr(r.near) === lyStr(r.far) ? "" : rangeFrom(A, B);
      res = `<div class="d">${lyStr(r.d)}</div>${from ? `<div class="r">${lyStr(r.near)} to ${lyStr(r.far)}, ${from}</div>` : ""}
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
  render();
  return {
    active: () => on,
    /** a star was picked and its record read, or an object with a place was picked */
    picked(s: MeterStar) {
      if (!on) return;
      if (same(s, A) || same(s, B)) return;   // also the star picked again after a change of position
      if (!A) A = s; else if (!B) { B = s; setTimeout(frame, 0); } else { A = s; B = null; }
      render();
    },
    /** what to draw: the two stars and the line between them, with the distance at its middle */
    ends: (): { A: MeterStar | null; B: MeterStar | null; text: string } => ({ A: on ? A : null, B: on ? B : null, text: A && B ? lyStr(separation(A, B).d) : "" }),
  };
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
