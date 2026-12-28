// #119: how many stars are in view, and how many there are in all at the distance error set now. The splat pass counts
// the stars in view on the GPU as it draws them (SPLAT in main.ts); main.ts reads the count back a few times a second.
// In all is every star of the position at the distance error set, drawn yet or not: the Stars control's number
// (stars-control.ts). It sits at the top right, the owner's pick of three (2026-12-23)
import { NOTES_STORE, type Atlas } from "./tiles";

const TIP = "Stars centred on screen out of all stars at this distance error setting. The count includes faint stars that form the glow of the Milky Way.";
/** The tip with the tiles (?stars=tiles): in all is every star of the layers shown, loaded or not. */
export const TILES_TIP = "Stars centred on screen out of all stars in the active layers. The count includes faint stars that form the glow of the Milky Way.";
// as the menu writes star counts: millions with two decimals, smaller counts in full; from a billion on (the full
// tiles, 1.1 billion), billions with up to two decimals, not "1095.21 million"
export const said = (n: number) => n >= 1e9 ? `${String(+(n / 1e9).toFixed(2))} billion` : n >= 1e6 ? `${(n / 1e6).toFixed(2)} million` : n.toLocaleString("en-US");

/** The atlas's position, Light, Measured or Full. Its buttons are the Stars control under the counts (stars-control.ts);
 *  here, a search that finds a star only another position has goes there. notes: what a position streams, said once,
 *  before the first time it is picked, with Continue and Cancel; pick: go there. */
export type AtlasSwitch = { at: () => Atlas; notes: Partial<Record<Atlas, string>>; pick: (a: Atlas) => void };
// only that a note was read and continued is kept, by position
function seen(): Atlas[] { try { return JSON.parse(localStorage.getItem(NOTES_STORE) ?? "[]"); } catch { return []; } }
function see(a: Atlas) { try { localStorage.setItem(NOTES_STORE, JSON.stringify([...new Set([...seen(), a])])); } catch { /* private mode: asked again */ } }

export function createCount(tip = TIP, sw?: AtlasSwitch) {
  const box = document.createElement("div"); box.id = "count"; box.className = "ui";
  const view = document.createElement("span"), all = document.createElement("span");
  all.className = "ct-all";
  view.dataset.tip = tip; all.dataset.tip = tip;
  box.append(view, all);
  let note: HTMLDivElement | null = null;
  // a position with a note not yet read asks first; then, or else, it goes there. then: after the switch, if it stays
  // in this page (Measured to Full)
  const request = (a: Atlas, then?: () => void) => {
    if (!sw || a === sw.at()) { then?.(); return; }
    const text = sw.notes[a];
    if (!text || seen().includes(a)) { sw.pick(a); then?.(); return; }
    note!.innerHTML = `<p></p><div class="ct-acts"><button class="go">Continue</button><button class="no">Cancel</button></div>`;
    note!.querySelector("p")!.textContent = text;
    note!.classList.remove("hidden");
    note!.querySelector<HTMLButtonElement>(".go")!.onclick = () => { note!.classList.add("hidden"); see(a); sw.pick(a); then?.(); };
    note!.querySelector<HTMLButtonElement>(".no")!.onclick = () => note!.classList.add("hidden");
    note!.querySelector<HTMLButtonElement>(".go")!.focus();
  };
  if (sw) { note = document.createElement("div"); note.className = "ct-note hidden"; box.append(note); }
  document.body.append(box);
  const put = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
  return {
    show(inView: number, inAll: number) { put(view, `${said(inView)} stars in view`); put(all, `${said(inAll)} total`); },
    /** Go to a position as its button does, the note first if it has one not yet read. */
    request,
  };
}
