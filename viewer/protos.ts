// Prototypes for 1.4's smoke test (2026-12-26), on branch prototype/picks-1.4. Rough, not for merging.
//   ?ctl=a|b|c   the certainty slider and Light/Measured/Full as one control, three takes
//   ?card=a|b    a smaller star card, two takes
//   the distance meter: always on here, the ruler button by Menu, or L
import type { Atlas } from "./tiles";
import qh from "./qhist.json";

const params = new URLSearchParams(location.search);
export const CTL = (["a", "b", "c"].includes(params.get("ctl") ?? "") ? params.get("ctl") : null) as "a" | "b" | "c" | null;
export const CARD = (["a", "b"].includes(params.get("card") ?? "") ? params.get("card") : null) as "a" | "b" | null;

// the slider's scale, as main.ts has it
const relFromSlider = (s: number) => s <= 90 ? 0.01 * Math.pow(10, s / 90) : 0.1 * Math.pow(31, (s - 90) / 10);
const qFromRel = (rel: number) => Math.max(0, Math.min(255, Math.round((Math.log10(rel) + 3) / 3.5 * 255)));
export const maxQAt = (s: number) => s >= 100 ? 255 : qFromRel(relFromSlider(s));
const Q10 = qFromRel(0.1);

// stars by certainty byte: the Light file, the Measured tree and the Estimated tree, counted from the files on disk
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

export type CtlEnv = {
  atlas: () => Atlas;
  /** go to a position: its note first, the first time; a new page except Measured to Full */
  request: (a: Atlas) => void;
  pos: () => number;
  setPos: (s: number) => void;
  cost: Record<Atlas, string>;
};

const KEY = "proto-cert";
/** The slider's position across a change of position (a new page): kept for this tab. */
export function keptPos(a: Atlas): number | null {
  try { const v = sessionStorage.getItem(KEY); if (v !== null) return Number(v); } catch { /* none */ }
  return a === "light" ? null : 100;
}
const keep = (s: number) => { try { sessionStorage.setItem(KEY, String(s)); } catch { /* none */ } };

function css(text: string) { const el = document.createElement("style"); el.textContent = text; document.head.append(el); }

css(`
body.proto-ctl #count .ct-atlas { display: none; }
#pctl { margin: 10px 0 0 auto; width: 300px; text-align: left; font-size: 13px; line-height: 17px; color: #ddd; background: rgba(6,6,6,0.6);
  border: 1px solid rgba(255,255,255,0.22); border-radius: 12px; padding: 10px 12px 11px; font-family: Oxanium, sans-serif; white-space: normal; }
#pctl .seg { display: flex; border: 1px solid rgba(255,255,255,0.32); border-radius: 999px; overflow: hidden; }
#pctl .seg button { flex: 1; font: inherit; color: #9a9a9a; background: none; border: 0; padding: 5px 0 6px; cursor: pointer; line-height: 15px; }
#pctl .seg button small { display: block; font-size: 10.5px; color: #777; }
#pctl .seg button:hover { color: #ddd; }
#pctl .seg button.on { color: #fff; background: rgba(255,255,255,0.14); }
#pctl .seg button.on small { color: #bbb; }
#pctl .row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-top: 8px; }
#pctl .row b { color: #fff; font-weight: 600; }
#pctl .dim { color: #8a8a8a; }
#pctl .ends { display: flex; justify-content: space-between; color: #8a8a8a; font-size: 11px; margin-top: 1px; }
#pctl .strip { position: relative; height: 44px; margin-top: 6px; }
#pctl .strip svg { position: absolute; inset: 0; width: 100%; height: 100%; }
#pctl .strip input { position: absolute; left: -2px; right: -2px; bottom: -6px; width: calc(100% + 4px); margin: 0; height: 52px; opacity: 0; cursor: ew-resize; }
#pctl .what { margin-top: 7px; color: #cfcfcf; }
#pctl .ask { margin-top: 8px; padding: 8px 9px; border: 1px solid rgba(255,255,255,0.5); border-radius: 8px; color: #fff; }
#pctl .ask .acts { display: flex; gap: 8px; justify-content: flex-end; margin-top: 7px; }
#pctl .ask button, #pctl button.plain { font: inherit; padding: 3px 12px 4px; color: #fff; background: rgba(6,6,6,0.55); border: 1px solid rgba(255,255,255,0.32); border-radius: 999px; cursor: pointer; }
#pctl .ask button.go { border-color: #fff; background: rgba(255,255,255,0.13); }
#pctl .big { font-size: 22px; line-height: 26px; color: #fff; }
#pctl .zones { position: relative; height: 54px; margin-top: 8px; }
#pctl .zones svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
#pctl .zones input { position: absolute; left: -2px; width: calc(100% + 4px); top: 0; height: 36px; margin: 0; opacity: 0; cursor: ew-resize; }
#pctl table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
#pctl th, #pctl td { padding: 3px 4px; text-align: right; font-weight: 400; }
#pctl th:first-child, #pctl td:first-child { text-align: left; color: #9a9a9a; }
#pctl thead th { cursor: pointer; color: #9a9a9a; border-bottom: 1px solid rgba(255,255,255,0.18); }
#pctl thead th:first-child { cursor: default; }
#pctl thead th:hover:not(:first-child) { color: #fff; }
#pctl .col { background: rgba(255,255,255,0.11); color: #fff; }
#pctl thead th.col { color: #fff; }
#pctl td.zero { color: #555; }
#pctl tr.sum td { border-top: 1px solid rgba(255,255,255,0.18); }
#pctl tr.cost td { font-size: 11px; color: #8a8a8a; }
#pctl tr.cost td.col { color: #ccc; }
#pctl input.plainrange { width: 100%; margin: 6px 0 0; accent-color: #fff; }
`);

/** One control for the slider and the three positions, take a, b or c, under the counts at the top right. */
export function createCtl(variant: "a" | "b" | "c", env: CtlEnv) {
  const pill = document.querySelector<HTMLElement>("#count .ct-atlas"); if (pill) pill.style.display = "none";
  const old = document.getElementById("certainty"); if (old) old.style.display = "none";   // the menu's slider: this one instead
  const box = document.createElement("div"); box.id = "pctl";
  document.getElementById("count")!.append(box);
  let pending: { a: Atlas; s: number } | null = null;
  const go = (a: Atlas, s: number) => {
    keep(s);
    if (a === env.atlas()) { pending = null; env.setPos(s); render(); return; }
    pending = { a, s }; render();
  };
  const confirm = () => { if (!pending) return; const p = pending; pending = null; keep(p.s); env.setPos(p.s); env.request(p.a); render(); };
  const askHtml = () => pending ? `<div class="ask">${NAMES[pending.a]}: ${total(pending.a, pending.s) >= 1e9 ? said(total(pending.a, pending.s)) : said(total(pending.a, pending.s))} stars. ${env.cost[pending.a]}
    <div class="acts"><button class="no">Stay on ${NAMES[env.atlas()]}</button><button class="go">Switch</button></div></div>` : "";
  const wireAsk = () => {
    box.querySelector<HTMLButtonElement>(".ask .go")?.addEventListener("click", confirm);
    box.querySelector<HTMLButtonElement>(".ask .no")?.addEventListener("click", () => { pending = null; render(); });
  };
  const drawnSentence = (a: Atlas, s: number) => {
    const k = kinds(a, s), parts: string[] = [];
    if (k.measured) parts.push(`${said(k.measured)} measured`);
    if (k.uncertain) parts.push(`${said(k.uncertain)} with an unsure parallax`);
    if (k.estimated) parts.push(`${said(k.estimated)} placed by a model`);
    return parts.length ? parts.join(", ") : "No stars";
  };

  // ---------- a: the switch, and under it the slider drawn as the stars it keeps ----------
  function renderA() {
    const a = env.atlas(), s = env.pos();
    const W = 276, Hh = 36, n = 40;
    let bars = "", peak = 1;
    const cols: { m: number; e: number; u: number; s0: number }[] = [];
    for (let i = 0; i < n; i++) {
      const s0 = i / n * 100, s1 = (i + 1) / n * 100;
      const q0 = i === 0 ? 0 : maxQAt(s0) + 1, q1 = i === n - 1 ? 255 : maxQAt(s1);
      const m = a === "light" ? between(C.light, q0, Math.min(q1, Q10)) : between(C.v, q0, q1);
      const u = a === "light" ? between(C.light, Math.max(q0, Q10 + 1), q1) : 0;
      // Measured: what Full would add, ghosted
      const e = between(C.e, q0, q1);
      cols.push({ m, e, u, s0 }); peak = Math.max(peak, m + u + e);
    }
    const hgt = (v: number) => v <= 0 ? 0 : Math.max(1.5, Math.pow(v / peak, 0.3) * Hh);
    cols.forEach((c, i) => {
      const x = i / n * W, w = W / n - 0.6, on = c.s0 < s;
      const mh = hgt(c.m + c.u), eh = hgt(c.m + c.u + c.e) - mh;
      if (mh > 0) bars += `<rect x="${x.toFixed(1)}" y="${(Hh - mh).toFixed(1)}" width="${w.toFixed(1)}" height="${mh.toFixed(1)}" fill="${on ? (c.u && !c.m ? "#bbb" : "#fff") : "#444"}"/>`;
      if (c.e > 0 && eh > 0.3) {
        const drawn = a === "full" && on;
        bars += `<rect x="${(x + 0.4).toFixed(1)}" y="${(Hh - mh - eh + 0.4).toFixed(1)}" width="${(w - 0.8).toFixed(1)}" height="${(eh - 0.4).toFixed(1)}" fill="${drawn ? "#9a9a9a" : "none"}" stroke="${drawn ? "none" : "#555"}" stroke-width="0.6"/>`;
      }
    });
    const x10 = 0.9 * W, xs = Math.min(1, s / 100) * W;
    bars += `<line x1="${x10}" x2="${x10}" y1="0" y2="${Hh + 4}" stroke="#777" stroke-dasharray="2 2"/>`;
    bars += `<line x1="${xs}" x2="${xs}" y1="-2" y2="${Hh + 6}" stroke="#fff" stroke-width="2"/>`;
    const k = kinds(a, s);
    box.innerHTML = `<div class="seg">${(["light", "measured", "full"] as Atlas[]).map((p) =>
      `<button data-a="${p}" class="${p === a ? "on" : ""}">${NAMES[p]}<small>${short(total(p, 100))}, ${p === "light" ? env.cost.light.split(",")[0] : "streamed"}</small></button>`).join("")}</div>
      <div class="row"><span>Distance sure within <b>${pctOf(s)}</b></span><span><b>${said(total(a, s))}</b></span></div>
      <div class="strip"><svg viewBox="0 -3 ${W} ${Hh + 10}" preserveAspectRatio="none">${bars}</svg><input type="range" min="0" max="100" step="0.5" value="${s}"></div>
      <div class="ends"><span>1%</span><span style="margin-left:52%">10%</span><span>any</span></div>
      <div class="what">${drawnSentence(a, s)}${a !== "full" && s > 90 && kinds("full", s).estimated > 0 ? `<br><span class="dim">Full would add ${said(kinds("full", s).estimated)} placed by a model (outlined)</span>` : a === "full" && s <= 90 ? `<br><span class="dim">Past 10%: ${said(kinds("full", 100).estimated)} placed by a model</span>` : ""}</div>
      <div class="row dim"><span>${env.cost[a]}</span></div>${askHtml()}`;
    void k;
    box.querySelectorAll<HTMLButtonElement>(".seg button").forEach((b) => b.onclick = () => go(b.dataset.a as Atlas, b.dataset.a === "light" ? Math.min(env.pos(), 100) : env.pos()));
    const inp = box.querySelector<HTMLInputElement>(".strip input")!;
    inp.oninput = () => { env.setPos(Number(inp.value)); keep(Number(inp.value)); renderSoon(); };
    wireAsk();
  }

  // ---------- b: one slider, from the fewest stars to every star; the positions are stretches of it ----------
  type Zone = { a: Atlas; s0: number; s1: number; n0: number; n1: number; t0: number; t1: number };
  const zones: Zone[] = (() => {
    const lAll = total("light", 100);
    let sM = 0; while (sM < 100 && total("measured", sM) < lAll) sM += 0.5;
    const z: Zone[] = [
      { a: "light", s0: 0, s1: 100, n0: total("light", 0), n1: lAll, t0: 0, t1: 0 },
      { a: "measured", s0: sM, s1: 100, n0: total("measured", sM), n1: total("measured", 100), t0: 0, t1: 0 },
      { a: "full", s0: 90, s1: 100, n0: total("full", 90), n1: total("full", 100), t0: 0, t1: 0 },
    ];
    const span = z.map((q) => Math.max(0.35, Math.log10(q.n1 / q.n0)));
    const sum = span.reduce((x, y) => x + y, 0);
    let t = 0; z.forEach((q, i) => { q.t0 = t; t += span[i] / sum; q.t1 = t; });
    return z;
  })();
  const sOf = (z: Zone, f: number) => {   // f 0..1 along the zone, even in log(stars)
    const want = Math.log10(z.n0) + f * (Math.log10(z.n1) - Math.log10(z.n0));
    let best = z.s0, err = Infinity;
    for (let s = z.s0; s <= z.s1 + 1e-9; s += 0.5) { const e = Math.abs(Math.log10(Math.max(1, total(z.a, s))) - want); if (e < err) { err = e; best = s; } }
    return best;
  };
  const tOf = (a: Atlas, s: number) => {
    const z = zones.find((q) => q.a === a)!;
    const n = Math.max(z.n0, Math.min(z.n1, total(a, s)));
    const f = z.n1 > z.n0 ? (Math.log10(n) - Math.log10(z.n0)) / (Math.log10(z.n1) - Math.log10(z.n0)) : 0;
    return z.t0 + f * (z.t1 - z.t0);
  };
  let dragT: number | null = null;
  function renderB() {
    const a = env.atlas(), s = env.pos();
    const t = dragT ?? tOf(a, s);
    const z = zones.find((q) => t >= q.t0 && t <= q.t1 + 1e-9) ?? zones[2];
    const sAt = sOf(z, (t - z.t0) / Math.max(1e-9, z.t1 - z.t0));
    const W = 276, n = total(z.a, sAt);
    let svg = "";
    for (const q of zones) {
      const x0 = q.t0 * W, x1 = q.t1 * W, cur = q.a === z.a;
      svg += `<rect x="${x0 + 1}" y="10" width="${x1 - x0 - 2}" height="8" rx="4" fill="${cur ? "#fff" : "none"}" stroke="${cur ? "#fff" : "#666"}"/>`;
      svg += `<text x="${(x0 + x1) / 2}" y="34" text-anchor="middle" fill="${cur ? "#fff" : "#888"}" font-size="12">${NAMES[q.a]}</text>`;
      svg += `<text x="${(x0 + x1) / 2}" y="48" text-anchor="middle" fill="#777" font-size="10.5">${q.a === "light" ? env.cost.light.split(",")[0] : "streamed"}</text>`;
    }
    svg += `<circle cx="${t * W}" cy="14" r="7" fill="#000" stroke="#fff" stroke-width="2"/>`;
    const kindLine = z.a === "light"
      ? (sAt > 90 ? `Bright stars, some with an unsure parallax` : `Bright stars, distance sure within ${pctOf(sAt)}`)
      : z.a === "measured" ? `Every measured star, sure within ${pctOf(sAt)}` : `Measured stars, and model-placed ones whose parallax is sure within ${pctOf(sAt)}`;
    const moving = z.a !== a;
    box.innerHTML = `<div class="big">${said(n)} stars</div><div class="dim">${kindLine}</div>
      <div class="zones"><svg viewBox="0 0 ${W} 54">${svg}</svg><input type="range" min="0" max="1000" step="1" value="${Math.round(t * 1000)}"></div>
      <div class="row dim"><span>${moving ? `Let go to switch to ${NAMES[z.a]}: ${env.cost[z.a]}` : env.cost[a]}</span></div>${askHtml()}`;
    const inp = box.querySelector<HTMLInputElement>(".zones input")!;
    inp.oninput = () => {
      dragT = Number(inp.value) / 1000;
      const zz = zones.find((q) => dragT! >= q.t0 && dragT! <= q.t1 + 1e-9) ?? zones[2];
      if (zz.a === env.atlas()) { const v = sOf(zz, (dragT! - zz.t0) / Math.max(1e-9, zz.t1 - zz.t0)); env.setPos(v); keep(v); }
      renderSoon(true);
    };
    inp.onchange = () => {
      const tt = Number(inp.value) / 1000, zz = zones.find((q) => tt >= q.t0 && tt <= q.t1 + 1e-9) ?? zones[2];
      const v = sOf(zz, (tt - zz.t0) / Math.max(1e-9, zz.t1 - zz.t0));
      dragT = null; go(zz.a, v);
    };
    wireAsk();
  }

  // ---------- c: a table, positions across and kinds of star down; the slider changes every column ----------
  function renderC() {
    const a = env.atlas(), s = env.pos();
    const ps: Atlas[] = ["light", "measured", "full"];
    const ks = ps.map((p) => kinds(p, s));
    const cell = (v: number, p: Atlas) => `<td class="${p === a ? "col" : ""}${v ? "" : " zero"}">${v ? short(v) : "none"}</td>`;
    box.innerHTML = `<table><thead><tr><th>Stars drawn</th>${ps.map((p) => `<th data-a="${p}" class="${p === a ? "col" : ""}">${NAMES[p]}</th>`).join("")}</tr></thead><tbody>
      <tr><td title="Placed by their own parallax, sure within 10%">Measured</td>${ps.map((p, i) => cell(ks[i].measured, p)).join("")}</tr>
      <tr><td title="Placed by their own parallax, which is less sure than 10%">Unsure parallax</td>${ps.map((p, i) => cell(ks[i].uncertain, p)).join("")}</tr>
      <tr><td title="The parallax alone is too unsure: placed by Bailer-Jones et al. 2021's estimate. The slider goes by how sure the parallax is.">Model-placed</td>${ps.map((p, i) => cell(ks[i].estimated, p)).join("")}</tr>
      <tr class="sum"><td>All</td>${ps.map((p, i) => cell(ks[i].measured + ks[i].uncertain + ks[i].estimated, p)).join("")}</tr>
      <tr class="cost"><td>To open</td>${ps.map((p) => `<td class="${p === a ? "col" : ""}">${p === "light" ? env.cost.light.split(",")[0] : "0.6 GB"}</td>`).join("")}</tr>
      <tr class="cost"><td>Each flight</td>${ps.map((p) => `<td class="${p === a ? "col" : ""}">${p === "light" ? "none" : p === "measured" ? "0.1 to 0.2 GB" : "0.1 to 0.5 GB"}</td>`).join("")}</tr>
      </tbody></table>
      <div class="row"><span>Parallax sure within <b>${pctOf(s)}</b></span></div>
      <input class="plainrange" type="range" min="0" max="100" step="0.5" value="${s}">
      <div class="ends"><span>1%</span><span style="margin-left:52%">10%</span><span>any</span></div>${askHtml()}`;
    box.querySelectorAll<HTMLElement>("thead th[data-a]").forEach((b) => b.onclick = () => go(b.dataset.a as Atlas, env.pos()));
    const inp = box.querySelector<HTMLInputElement>("input.plainrange")!;
    inp.oninput = () => { env.setPos(Number(inp.value)); keep(Number(inp.value)); renderSoon(); };
    wireAsk();
  }

  // re-render on the next frame, keeping a range input that is being dragged
  let raf = 0;
  function renderSoon(keepInput = false) {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; if (keepInput || (document.activeElement as HTMLElement | null)?.closest?.("#pctl input")) partial(); else render(); });
  }
  // while dragging, only the parts that are not the input change
  function partial() {
    const inp = box.querySelector<HTMLInputElement>("input")!;
    const val = inp.value, focused = document.activeElement === inp;
    render();
    const again = box.querySelector<HTMLInputElement>("input")!;
    again.value = val; if (focused) again.focus();
  }
  function render() { if (variant === "a") renderA(); else if (variant === "b") renderB(); else renderC(); }
  render();
  return { render };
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
`);

const lyStr = (pc: number) => {
  if (!Number.isFinite(pc)) return "no far limit";
  const ly = pc * PC_LY;
  if (ly < 0.1) return `${(pc * 206265).toLocaleString("en", { maximumSignificantDigits: 3 })} AU`;
  return `${ly.toLocaleString("en", { maximumSignificantDigits: ly < 10 ? 3 : ly < 1000 ? 3 : 4, maximumFractionDigits: ly < 10 ? 2 : 0 })} ly`;
};

/** The meter: on, it takes the next star picked (by click, search or a view's list) as A, the one after as B, and shows
 *  the distance between them; a third pick starts over from it as A. Off by its ×, Esc or the button again. */
export function createMeter(env: { dock: HTMLElement; deselect: () => void; frame: (a: V3, b: V3) => void }) {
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
  const set = (v: boolean) => { on = v; if (!v) { A = B = null; } render(); };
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
#tag .pa-facts { display: flex; gap: 12px; }
#tag .pa-facts span, #tag .kind { cursor: default; }
#tag svg.thin { display: block; margin: 4px 0 3px; }
#tag .pb-d { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; margin-top: 4px; }
#tag .pb-d .big { font-size: 17px; color: #fff; }
#tag .pb-d .kind { font-size: 12px; color: #b0b0b0; }
#tag .pb-d .kind.est { color: var(--ink); }
#tag .pb-range { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #8a8a8a; margin: 3px 0 1px; }
#tag .pb-range svg.thin { margin: 0; }
#tag a.rec { font-size: 12px; padding: 2px 8px; border: 1px solid var(--line); border-radius: 999px; text-decoration: none; color: #ddd; }
`);
