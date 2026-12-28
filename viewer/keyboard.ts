// The dock above a phone's keyboard (the phone smoke test, 2026-12-28: with the keyboard up the app was pushed half off
// the screen, with an empty band above the keyboard). iOS keeps the page's size under the keyboard and pans the visible
// part to the search box; the dock, fixed to the bottom, stayed behind the keyboard. While a text box has the focus,
// the page is panned back to the top and the dock lifted onto the keyboard (html.kb drops its home-indicator inset,
// index.html). A desktop has no keyboard to lift it over: the visible part is the whole page, and nothing changes.
export function keepAboveKeyboard(dock: HTMLElement) {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const typing = () => {
    const a = document.activeElement;
    return a instanceof HTMLInputElement && !["checkbox", "range", "button"].includes(a.type);
  };
  const fit = () => {
    // a pinch zoom also shrinks the visible part: only the keyboard, at scale 1, lifts the dock
    if (typing() && Math.abs(vv.scale - 1) < 0.01 && vv.offsetTop > 0) window.scrollTo(0, 0);
    const kb = typing() && Math.abs(vv.scale - 1) < 0.01 ? Math.max(0, Math.round(root.clientHeight - vv.height - vv.offsetTop)) : 0;
    const on = kb > 40;   // less is a browser bar, not a keyboard
    root.classList.toggle("kb", on);
    dock.style.bottom = on ? `${kb}px` : "";
    if (on) root.style.setProperty("--kb-room", `${Math.round(vv.height)}px`);
    else root.style.removeProperty("--kb-room");
  };
  vv.addEventListener("resize", fit);
  vv.addEventListener("scroll", fit);
  addEventListener("focusin", fit);
  addEventListener("focusout", () => setTimeout(fit, 0));
}
