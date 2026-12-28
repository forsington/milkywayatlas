// Sliders dragged with a finger (the phone smoke test, 2026-12-28: on an iPhone the Stars slider could be tapped but
// not dragged). Safari's own range input only drags when the touch starts on its thumb, 12 px here, and the page's
// touch handling round it (touch-action, the panels that stop the canvas from seeing a touch) made even that unreliable.
// So a touch on any slider is handled here: the slider takes the touch (its touchstart refused, so the browser neither
// scrolls nor drags it its own way), and the value follows the finger along the track, from where it first lands, as
// a mouse drag on the track does. A mouse and a pen keep the browser's own slider.
import { css } from "./smallcard";

/** The thumb's width on a touch screen, as the style below draws it: the value is read along the track less the thumb. */
const THUMB = 20;

css(`
@media (pointer: coarse) {
  input[type=range] { height: 28px; }
  input[type=range]::-webkit-slider-thumb { width: ${THUMB}px; height: ${THUMB}px; margin-top: -${THUMB / 2 - 1}px; }
  input[type=range]::-moz-range-thumb { width: ${THUMB}px; height: ${THUMB}px; }
}
`);

const isRange = (t: EventTarget | null): t is HTMLInputElement => t instanceof HTMLInputElement && t.type === "range" && !t.disabled;

/** The value at a point along the slider, on its steps. */
function valueAt(inp: HTMLInputElement, x: number): string {
  const r = inp.getBoundingClientRect(), min = Number(inp.min || 0), max = Number(inp.max || 100);
  const step = inp.step === "any" ? 0 : Number(inp.step || 1);
  const th = Math.min(THUMB, r.width / 2), t = Math.max(0, Math.min(1, (x - r.left - th / 2) / Math.max(1, r.width - th)));
  let v = min + t * (max - min);
  if (step > 0) v = Math.min(max, min + Math.round((v - min) / step) * step);
  return String(+v.toFixed(6));
}

export function touchRanges() {
  let held: { inp: HTMLInputElement; id: number } | null = null;
  const move = (x: number) => {
    if (!held) return;
    const v = valueAt(held.inp, x);
    if (v === held.inp.value) return;
    held.inp.value = v;
    held.inp.dispatchEvent(new Event("input", { bubbles: true }));
  };
  // the browser's own touch handling of the slider: refused, so it neither scrolls the panel nor drags the slider
  document.addEventListener("touchstart", (e) => { if (isRange(e.target)) e.preventDefault(); }, { capture: true, passive: false });
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch" || !isRange(e.target) || held) return;
    held = { inp: e.target, id: e.pointerId };
    try { e.target.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    move(e.clientX);
  }, true);
  document.addEventListener("pointermove", (e) => { if (held?.id === e.pointerId) { e.preventDefault(); move(e.clientX); } }, true);
  const end = (e: PointerEvent) => {
    if (held?.id !== e.pointerId) return;
    const inp = held.inp; held = null;
    inp.dispatchEvent(new Event("change", { bubbles: true }));
  };
  document.addEventListener("pointerup", end, true);
  document.addEventListener("pointercancel", end, true);
}
