// Credits in a panel, as About is (the phone smoke test, 2026-12-28: "Make Credits use the same panel style with an X
// that About uses"): every link to /credits.html opens it in About's place, on the landing page and on the map, closed
// by its ×, Esc or Back. The map behind it stays as it was, and is not loaded again. The text is credits.html's, read
// once; the page stays for a link from elsewhere, in the same card.
const panel = () => document.getElementById("credits")!;
let filled: Promise<boolean> | null = null;
let onOpen = () => {};

export const creditsOpen = () => !panel().classList.contains("hidden");

function fill(): Promise<boolean> {
  return filled ??= (async () => {
    try {
      const res = await fetch("/credits.html");
      if (!res.ok) throw new Error(`/credits.html: HTTP ${res.status}`);
      const main = new DOMParser().parseFromString(await res.text(), "text/html").querySelector("main");
      if (!main) throw new Error("/credits.html: no main");
      main.querySelectorAll("script, .x").forEach((e) => e.remove());
      // a link out opens beside the map, which stays as it was
      for (const a of main.querySelectorAll<HTMLAnchorElement>('a[href]:not([href^="#"])')) { a.target = "_blank"; a.rel = "noopener"; }
      panel().querySelector(".body")!.replaceChildren(...[...main.childNodes].map((n) => document.importNode(n, true)));
      return true;
    } catch (e) { console.error(e); filled = null; return false; }
  })();
}

/** Close the panel; by Back when it was opened with an entry of its own, so Back and × leave the same history. */
export function closeCredits() {
  if (!creditsOpen()) return;
  if ((history.state as { credits?: boolean } | null)?.credits) { history.back(); return; }   // popstate closes it
  panel().classList.add("hidden");
}

async function openCredits(): Promise<boolean> {
  if (!(await fill())) return false;
  onOpen();
  const info = document.getElementById("info");
  if (info && !info.classList.contains("hidden")) { info.classList.add("hidden"); info.classList.remove("early"); }   // About from the landing page
  const p = panel();
  p.classList.toggle("early", !!document.getElementById("landing"));
  if (!creditsOpen()) history.pushState({ credits: true }, "");
  p.classList.remove("hidden");
  p.scrollTop = 0;
  return true;
}

/** Links to Credits open the panel; called once, by the landing page. */
export function wireCredits() {
  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.('a[href="/credits.html"]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    void openCredits().then((ok) => { if (!ok) location.assign("/credits.html"); });   // the panel could not be filled: the page
  });
  panel().querySelector<HTMLButtonElement>(".x")!.onclick = closeCredits;
  addEventListener("popstate", () => panel().classList.add("hidden"));
  // first of all the keys' listeners: Esc closes Credits and nothing else (not the star card behind it)
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !creditsOpen()) return;
    e.stopImmediatePropagation();
    closeCredits();
  }, { capture: true });
}

/** The map is up: Credits as the landing page left it closes, and opening it closes the map's other panels. */
export function creditsOnMap(opened: () => void) {
  const p = panel();
  if (p.classList.contains("early")) p.classList.add("hidden");
  p.classList.remove("early");
  onOpen = opened;
}
