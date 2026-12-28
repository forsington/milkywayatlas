// Issue #28: slower computers draw fewer stars. stars.bin is sorted brightest first, so drawing a shorter run from
// the start of the file leaves out the faintest stars first; every star drawn is still real.
//
// The signal is the GPU time of a frame when the browser has timestamp queries, else the time between frames. The
// browser's frame loop is capped at the display's rate (60 or 120 Hz), so frame intervals cannot show headroom on a
// 60 Hz display: there the count is raised on a probe now and then.
//
// Hysteresis: over budget, the count drops in proportion to a target of 85 % of the budget; it rises by a quarter
// only below 60 % of the budget. Costs grow about linearly with the count, so a rise lands at 60 % x 1.25 = 75 %,
// still under budget, and a drop lands above the rise threshold. Costs are not quite linear (a fixed part per frame,
// and noise), so a rise needs two calm measurements in a row, and a rise the next measurement finds over budget goes
// back to the count before it and doubles the wait before the next rise, up to a minute (a rise that holds halves it again): the count settles instead
// of swinging.
//
// Rises double while they are well under the last count found too heavy (the ceiling), then go by a quarter (the phone
// smoke test, 2026-12-28: an iPhone's Galaxy view in Light started at 70,000 stars and took minutes to climb to
// 422,000). The ceiling is forgotten once a rise near it holds: it was a passing slow moment (a flight, the file being
// read), or the view is lighter now. Frames come no quicker than the screen shows
// them: the quickest interval seen, loading included, is the screen's pace, and a frame is late only past the budget or
// that pace (up to 30 a second), whichever is longer. A phone saving power shows 30 frames a second, and its 33 ms frames cut the count to
// the floor however few stars were drawn.

export const FLOOR = 10_000;   // more than every star the eye can see (about 9,000 brighter than magnitude 6.5)

// #100, with the tiles (opts.screen): without a GPU clock, frames that come at the screen's own pace are not late. A
// screen, or a phone saving power, that shows 30 a second gives 33 ms between frames however few stars are drawn, so
// late is a median slower than 50 a second and a quarter slower than the quickest median seen since the page opened,
// as the black holes' governor tells it (blackhole.ts, #87)
//
// #100, with the tiles (opts.page): the cut fills the count a page at a time and stops short of a page that does not
// fit, so with the cut all in, what is drawn is up to a page under the count. A rise waited for the count itself, so
// once a slow moment had cut it the count stayed there (the phone check, 2026-12-28: three seconds of busy frames cut
// 6 million to 2.4 million for good).
//
// The most stars drawn while the frames were quick enough (held) is jumped back to: a slow moment (a flight, pages
// coming in on a phone) cut the count, and the rises took a second each to double back, ten seconds from tens of
// thousands (the owner's iPhone, 2026-12-28: 5,000 stars in view, 50,000 ten seconds later). The jump is a rise like
// the others: where the frames are slow at it the count goes back, and held with it.
export function createDrawBudget(total: number, gpu: boolean, budgetMs?: number, opts: { screen?: boolean; page?: number } = {}) {
  const budget = budgetMs ?? (gpu ? 12 : 1000 / 60);   // GPU: room left in a 60 fps frame for the rest; frames: 60 fps
  const over = gpu ? 1 : 1.2;   // frame intervals come in display steps, so allow a little before calling it slow
  let limit = total, samples: number[] = [], starSamples: number[] = [], skip = 0, last = -1e9, raiseWait = 1000, rose = 0, calm = 0, quickest = Infinity;
  let ceiling = Infinity, pace = Infinity;   // the least count found too heavy; the screen's interval
  let held = 0;   // the most stars drawn at a calm measurement
  const page = opts.page ?? 0;

  function set(n: number, now: number) {
    limit = Math.max(FLOOR, Math.min(total, Math.round(n)));
    samples = []; starSamples = []; skip = 6; last = now;   // timings already in flight belong to the old count
  }
  function push(ms: number, stars?: number) {
    if (skip > 0) { skip--; return; }
    samples.push(ms);
    if (stars !== undefined) starSamples.push(stars);
  }
  const median = (a: number[]) => { const s = a.sort((x, y) => x - y); return s[s.length >> 1]; };
  return {
    get limit() { return limit; },
    get budget() { return budget; },
    // a sample that cannot be a frame's (none, below nothing, a second or more) says nothing about the count. stars:
    // the time of the stars' pass in it, when known
    gpuSample(ms: number, stars?: number) {
      if (!gpu || !Number.isFinite(ms) || !(ms > 0) || !(ms < 1000)) return;
      push(ms, stars !== undefined && Number.isFinite(stars) && stars >= 0 ? Math.min(stars, ms) : undefined);
    },
    // once a frame: dt the time since the last frame, shown the stars from the file drawn this frame
    frame(now: number, dt: number, shown: number, loading: boolean): boolean {
      if (!gpu) {
        if (dt > 4 && dt < 250) pace = Math.min(pace, dt);
        if (loading || dt > 250) return false;   // reading the file, or the tab was hidden
        push(dt);
      }
      if (samples.length < 24 || now - last < 500) return false;
      const m = median(samples);
      // the stars' share of the frame: only it changes with the count. The rest (the maps, the kept picture's
      // remainder, the tone pass) stays, so a cut aims the stars at what the rest leaves of the budget, and where
      // the rest alone is over it the count holds: fewer stars would not make the frame quicker (Firefox's Galaxy
      // view, 2026-12-26: 25 million stars cut to 2 million, the frames no quicker). Without the stars' time, the
      // whole frame is the stars'
      const st = starSamples.length === samples.length ? Math.min(median(starSamples), m) : m, rest = m - st;
      samples = []; starSamples = [];
      const before = limit;
      quickest = Math.min(quickest, m);
      // without a GPU clock, frames cannot come quicker than the screen shows them
      // (30 a second at the slowest: a pace any slower is no screen's)
      const due = gpu ? budget : Math.max(budget, Math.min(pace, budget * 2.05));
      if (m > due * over && !(opts.screen && !gpu && m <= quickest * 1.25)) {
        calm = 0;
        if (shown > FLOOR) ceiling = Math.min(ceiling, shown);
        // the last rise was one too many: undo it. Without a GPU clock always, since a frame just past the screen's
        // interval waits for the next one and reads as twice as long
        if (rose && held > rose && limit >= held) held = rose;   // the jump back was one too many: not again
        if (rose && (m < due * 1.5 || !gpu)) set(rose, now);
        else if (shown > FLOOR && st > 0 && rest < 0.85 * due) set(shown * Math.max(0.5, Math.min(0.9, (0.85 * due - rest) / st)), now);
        if (rose) raiseWait = Math.min(raiseWait * 2, 60000);
        rose = 0;
      } else {
        // a rise that holds near the ceiling says the ceiling was a passing slow moment (a flight, a file being read)
        if (rose) { raiseWait = Math.max(1000, raiseWait / 2); if (limit >= 0.75 * ceiling) ceiling = Infinity; }
        rose = 0;
        // a rise of a quarter lands at 75 % of the budget at most; with the GPU's time, a doubling is made only where
        // it lands there too
        const room = st > 0 ? (budget * 0.75 - rest) / st : 2;
        calm = rest + 1.25 * st < budget * 0.75 || !gpu ? calm + 1 : 0;
        held = Math.max(held, shown);
        if (limit < total && shown >= limit - page && now - last > raiseWait && calm >= 2) {
          // back to the count that held, if that is more than double (with the GPU's time, as far as it lands at 75 %
          // of the budget); else double while that stays under 80 % of the ceiling, else a quarter
          const up = Math.min(2, gpu ? room : 2, 0.8 * ceiling / limit), back = gpu ? Math.min(held, limit * room) : held;
          rose = limit; calm = 0; set(back > limit * 2 ? back : limit * Math.max(1.25, up), now);
        }
      }
      return limit !== before;
    },
  };
}
