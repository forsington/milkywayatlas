// The small card beside whatever is picked: a star, the Sun, a planet, the Moon, a spacecraft, a structure or a nearby
// galaxy, in one layout (the owner, 2026-12-26: B's layout with A's data, at the 1.4 smoke test). Details opens the
// full sheet or panel in its place.

/** A style sheet added to the page, for a module's own parts. */
export function css(text: string) { const el = document.createElement("style"); el.textContent = text; document.head.append(el); }
export const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** A distance range: its near number, a line from the Sun (left) to twice the distance (right) with the band on it, its
 *  far number. lyOf: a number of light-years, without the unit. */
export function rangeHtml(g: { near: number; d: number; far: number }, lyOf: (pc: number) => string) {
  const W = 200, hi = 2 * g.d, X = (pc: number) => 1 + Math.min(1, Math.max(0, pc / hi)) * (W - 2);
  const x0 = X(g.near), x1 = Number.isFinite(g.far) ? X(g.far) : W - 1, xd = X(g.d);
  const t = `Distance lies between ${lyOf(g.near)} and ${Number.isFinite(g.far) ? lyOf(g.far) + " ly" : "no far limit"}, with about two chances in three`;
  return `<div class="pc-range"${tipAttr(t)}><span>${lyOf(g.near)}</span><svg viewBox="0 0 ${W} 9" preserveAspectRatio="none"><line x1="1" x2="${W - 1}" y1="4.5" y2="4.5" stroke="#555" vector-effect="non-scaling-stroke"/>
    <rect x="${x0.toFixed(1)}" y="2.5" width="${Math.max(1.5, x1 - x0).toFixed(1)}" height="4" fill="#cfcfcf"/><line x1="${xd.toFixed(1)}" x2="${xd.toFixed(1)}" y1="0" y2="9" stroke="#fff" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><span>${Number.isFinite(g.far) ? lyOf(g.far) : "no limit"}</span></div>`;
}
export type Fact = [label: string, value: string | null | undefined, tip?: string];
const tipAttr = (t?: string) => t ? ` data-tip="${esc(t)}"` : "";
/** name (with its colour dot), other names, the main figure with the kind on the right, an optional range row, one
 *  row of up to three labelled facts (those with no value left out), then the buttons. Text in is plain; html fields
 *  (dot, range, buttons) are markup. */
export function smallCard(o: { title: string; dot?: string; also?: string; main?: string; mainTip?: string; kind?: string; kindTip?: string; kindEst?: boolean;
  range?: string; facts?: Fact[]; buttons: string }) {
  const fs = (o.facts ?? []).filter((f) => f[1]).slice(0, 3);
  return `<button class="x" title="Close">×</button><div class="t1">${o.dot ? `<span class="dot" style="background:${o.dot}"></span>` : ""}<b>${esc(o.title)}</b></div>
    ${o.also ? `<div class="t2 dimmer pc-also">${esc(o.also)}</div>` : ""}
    ${o.main || o.kind ? `<div class="pc-d"><span class="big"${tipAttr(o.mainTip)}>${esc(o.main ?? "")}</span>${o.kind ? `<span class="kind${o.kindEst ? " est" : ""}"${tipAttr(o.kindTip)}>${esc(o.kind)}</span>` : ""}</div>` : ""}
    ${o.range ?? ""}
    ${fs.length ? `<div class="pc-facts">${fs.map(([l, v, t]) => `<div${tipAttr(t)}><span>${esc(l)}</span>${esc(v!)}</div>`).join("")}</div>` : ""}
    <div class="tagbtns">${o.buttons}</div>`;
}

css(`
#tag { min-width: 236px; max-width: 320px; }
#tag .pc-also { margin-top: 0; }
#tag .pc-d { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; margin-top: 5px; }
#tag .pc-d .big { font-size: 18px; line-height: 22px; color: #fff; }
#tag .pc-d .kind { font-size: 12px; color: #b0b0b0; cursor: default; }
#tag .pc-d .kind.est { color: var(--ink); }
#tag .pc-range { display: flex; align-items: center; gap: 7px; font-size: 11px; color: #8a8a8a; margin: 4px 0 2px; cursor: default; }
#tag .pc-range svg { flex: 1; height: 9px; min-width: 60px; }
#tag .pc-facts { display: flex; justify-content: space-between; gap: 12px; margin-top: 7px; font-size: 12.5px; color: #e4e4e4; }
#tag .pc-facts div { cursor: default; white-space: nowrap; min-width: 0; }
#tag .pc-facts div:last-child:not(:first-child) { text-align: right; }
#tag .pc-facts span { display: block; font-size: 10.5px; line-height: 13px; color: #7c7c7c; }
#tag .tagbtns { margin-top: 8px; }
#tag a.rec { font-size: 12px; padding: 2px 8px; border: 1px solid var(--line); border-radius: 999px; text-decoration: none; color: #ddd; display: inline-flex; align-items: center; }
`);
