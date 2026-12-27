// 1.4 (#100): the light maps' light, drawn. tiles.ts keeps each tile's map on the GPU, cell by cell, and says each frame
// what changed: the pages whose weight changed and the maps whose weight did. Here the first two passes take that into
// each cell's D, the share of each bin's light the drawn stars and the children's maps show (a star adds its own
// share at its page's new weight less its old, rounded the same way both times, so nothing is left behind as pages come
// and go), and the kept picture's pages into Dk the same way. The cells' pass then draws what is left (the
// remainder: the bin's light at the map's weight, less D) on the screen, before the tone step. So the CPU's work grows
// with what changes, not with the cells there are.
//
// A cell is not drawn into the full-size light buffer as a disc: that costs the pixels it covers. Each cell's light is
// added, at the place in the cell where its light sits, to one of a few light buffers, each half the size of the one
// before, the one in which the cell is about one pixel wide (the full-size buffer itself for a cell narrower than a
// pixel). It goes to the four pixels round that place, in proportion to how near each is, so the light of neighbouring
// cells joins without a seam. Then each buffer is enlarged into the next finer one, two times each way, by the same
// weights, the coarsest first, and the finest into the frame's own light buffer, where the tone step finds it with the
// stars' light. A cell costs one thread and four adds, however much sky it covers.
//
// The coarsest buffer's pixel is about 10 degrees across (COARSEST): a cell drawn as one point there puts its light at
// its light's mean place, which errs, on today's stars from the Sun, by 0.2 % of the cell's light in cells 10 to 20
// degrees wide (at most 1.4 %), and 0.6 % in cells 20 to 40 degrees wide (at most 5 %). A cell wider than about 14
// degrees, past what the coarsest buffer draws as a point, is spread over the angle it covers in that buffer. The cell
// the camera is in is left out: seen from inside, its light has no place (tiles.ts counts it as late). A cell is drawn
// over two pixels a side at least, so on a small window a cell that shrinks to a pixel does not light that one pixel
// alone (the pop of a map's light is counted in light a pixel).
//
// The kept picture (still.ts): each cell also carries its baked pages' light, by bin. Where the picture covers the
// cell (its direction within the picture's view and margin), that light is taken off at the picture's weight; outside,
// as when the head has turned past the picture's edge, the map shows it.
//
// Colour: a cell's light comes in bins of colour index; each bin is drawn in the colour of the middle of its bin by the
// look's own table, so a look's colours apply. Where the stars are coloured by the distance error the map's light is
// drawn neutral, as bright as it is. Where a map colours them (maps.ts), each bin by the map's table instead: the colour
// of its stars on the map and how much of their light is singled out, or the look's colour times a weight; for height,
// the table is read at the cell's place on the height scale. For Star type, Metallicity and Age, a cell whose stars
// have come (pipeline/map_cells.py, tiles.ts glowCells) takes its colour from them instead: the mix of types, or the
// mean place on the scale, by count of stars, so the glow shows the faint many and not only the bright few.
import { SHARE_Q, type Pool } from "./tiles";
import { GLOW_ENTRIES, HEIGHT_PLACE } from "./maps";
/** A map's colours for the light maps (maps.ts), GLOW_ENTRIES vec4f:
 *    0-255  by bin (its middle, (k * 256 + 128) / bins): rgb added, w times the look's colour; for height, by place
 *  256-511  by a cell's mean place on the scale: rgb its colour, luminance 1; w the share of its stars singled out
 *  512-519  by bin: x the share of its light inside the box
 *  520-523  by type: rgb its colour, luminance 1; w its weight (lifted when singled out, dimmed when not)
 *      524  x lift, y the rest's weight, z the weight of stars without a value, w which value: 0 metallicity, 1 age
 *  cells: by the cells' stars (a value map, or Star type), else by bin; height: by the cell's place.
 *  For Star type the light maps carry the types' light, not a colour: main sequence, subgiants, giants as r, g, b. */
export type MapGlow = { table: GPUBuffer; height: boolean; cells: "value" | "type" | null };

const LEVELS = 8;                        // the most buffers below the full-size one
const COARSEST = Math.tan(10 * Math.PI / 180);   // the coarsest buffer's pixel: about 10 degrees at the middle of the view
const WIDE = 64;                         // a wide cell's reach in the coarsest buffer's pixels, at most

// a bin's whole light in D and Dk: a star's share is rounded to 2^-22 of its cell's bin, so stars too faint for one step
// of that (a share under 2^-23) are not taken off; a tile's 65,536 stars at most leave 0.8 % that way, and only where
// one star holds nearly all of a cell's light
const ONE = 2 ** 22;
const ROUNDING = 2 ** -9;   // as tiles.ts: a remainder below this share of its bin's light at the map's weight is rounding

const SHARED = /* wgsl */`
struct Pyr { levels: u32, neutral: u32, fpx: f32, bins: u32, chunks: u32, measure: u32, frame: u32, gate: u32,
  kr: vec4f, ku: vec4f, kf: vec4f, kg: vec4f,   // the kept picture: its camera's axes (.w: tan of the half-view across and up, margin in); kg.x weight where it covers, kg.y everywhere
  size: array<vec4u, ${LEVELS + 1}> };
fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn rnd(v: u32) -> f32 { return f32(pcg(v)) / 4294967296.0; }
struct Cell { pos: vec3f, id: u32, h: vec4u, up: u32, sh: u32, q0: u32, q1: u32 };   // sh: the shares by certainty (tiles.ts .gq)
fn halfOf(h: vec4u, k: u32) -> f32 { let v = unpack2x16float(h[k >> 1u]); return select(v.y, v.x, (k & 1u) == 0u); }
const ONE = ${ONE}.0;
`;

// The certainty slider (smoke test round 7): a cell's share of its light from stars the slider lets through at
// certainty byte q (pipeline/map_shares.py, a byte a step, 1 + 254 * sqrt(share)): between two of its steps,
// linearly, and from the last up to all at 255. A cell whose shares have not come (0) takes its parent's, which holds
// the same place and came first, up to three levels; else all of it, as before the slider counted
const SHARE = /* wgsl */`
var<private> SHARE_Q: array<u32, ${SHARE_Q.length + 1}> = array<u32, ${SHARE_Q.length + 1}>(${SHARE_Q.join("u, ")}u, 255u);
fn shareByte(c: Cell, j: u32) -> f32 {
  if (j >= ${SHARE_Q.length}u) { return 1.0; }
  let v = max(f32((c.sh >> (8u * j)) & 255u) - 1.0, 0.0) / 254.0;
  return v * v;
}
fn shareAt(slot: u32, q: u32) -> f32 {
  if (q >= 255u) { return 1.0; }
  var c = cells[slot];
  for (var n = 0u; n < 3u && c.sh == 0u && c.up != 0xffffffffu; n++) { c = cells[c.up]; }
  if (c.sh == 0u) { return 1.0; }
  if (q <= SHARE_Q[0]) { return shareByte(c, 0u); }
  var j = 0u;
  while (j < ${SHARE_Q.length}u && q >= SHARE_Q[j + 1u]) { j++; }
  let a = SHARE_Q[j]; let b = SHARE_Q[j + 1u];
  return mix(shareByte(c, j), shareByte(c, j + 1u), f32(q - a) / f32(b - a));
}
fn lightOf(h: vec4u) -> f32 { var t = 0.0; for (var k = 0u; k < 8u; k++) { t += halfOf(h, k); } return t; }
`;

// the changes: each star of a page whose weight changed adds its share of its cell's bin at the new weight less the old
// (D), and the same at the picture's weight, 1 while baked (Dk); each cell of a map whose weight changed its share of
// its parent's cell. Dk is cleared whole when the picture is let go of
const CHANGES = SHARED + SHARE + /* wgsl */`
struct Star { pos: vec3f, p: u32 };
struct Delta { start: u32, count: u32, base: u32, n: u32, lo: vec3f, cs: f32, grid: u32, bins: u32, inv: f32, p0: u32, w: vec4f };
struct Kid { start: u32, count: u32, ratio: f32, p0: u32, w: vec4f };   // w.z: the gate (its bits)
@group(0) @binding(0) var<storage, read> deltas: array<Delta>;
@group(0) @binding(1) var<storage, read> stars: array<Star>;
@group(0) @binding(2) var<storage, read> cells: array<Cell>;
@group(0) @binding(3) var<storage, read_write> acc: array<atomic<i32>>;
@group(0) @binding(4) var<storage, read> kids: array<Kid>;
fn cellOf(x: f32, lo: f32, cs: f32, G: u32) -> u32 { return u32(clamp(ceil((x - lo) / cs) - 1.0, 0.0, f32(G - 1u))); }
fn change(at: u32, x: f32, w0: f32, w1: f32) {
  let d = i32(round(w1 * x)) - i32(round(w0 * x));
  if (d != 0) { atomicAdd(&acc[at], d); }
}
@compute @workgroup_size(256)
fn page(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let wi = wg.x + wg.y * 65535u;
  let e = deltas[wi / 32u];
  let i = (wi % 32u) * 256u + li;
  if (i >= e.count) { return; }
  let s = stars[e.start + i];
  // the slider: in D's word 18 at the gate before (qa) and now (qb). A page whose weights stay and whose star the
  // slider's move does not cross has nothing to say
  let q = s.p >> 24u;
  let inA = q <= (e.p0 & 255u); let inB = q <= ((e.p0 >> 8u) & 255u);
  if (e.w.x == e.w.y && e.w.z == e.w.w && inA == inB) { return; }
  let G = e.grid;
  // a cell holds its upper faces, not its lower, as an octant does (build_tiles.py, cell_of)
  let id = (cellOf(s.pos.x, e.lo.x, e.cs, G) * G + cellOf(s.pos.y, e.lo.y, e.cs, G)) * G + cellOf(s.pos.z, e.lo.z, e.cs, G);
  var lo = 0u; var hi = e.n;
  while (lo < hi) { let m = (lo + hi) / 2u; if (cells[e.base + m].id < id) { lo = m + 1u; } else { hi = m; } }
  if (lo >= e.n) { return; }
  let c = e.base + lo;
  if (cells[c].id != id) { return; }
  let k = (((s.p >> 16u) & 255u) * e.bins) >> 8u;
  let L = halfOf(cells[c].h, k);
  if (!(L > 0.0)) { return; }
  let light = pow(10.0, -0.4 * (f32(s.p & 0xffffu) / 1000.0 - 15.0)) * e.inv;
  change(c * 20u + 18u, light / lightOf(cells[c].h) * ONE, select(0.0, e.w.x, inA), select(0.0, e.w.y, inB));
  let x = light / L * ONE;
  change(c * 20u + k, x, e.w.x, e.w.y);
  change(c * 20u + 8u + k, x, e.w.z, e.w.w);
}
@compute @workgroup_size(256)
fn kid(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let e = kids[wg.x + wg.y * 65535u];
  if (li >= e.count) { return; }
  let slot = e.start + li;
  let c = cells[slot];
  if (c.up == 0xffffffffu) { return; }
  let h = cells[c.up].h;
  // the slider: the cell's light that passes it, at the map's weight now, as a share of its parent's cell's light, in
  // the parent's word 18; the cell keeps what it put there in its own word 19, so this is worked out whole each time
  let Lp = lightOf(h);
  var put = 0;
  if (Lp > 0.0) { put = i32(round(e.w.y * lightOf(c.h) * shareAt(slot, bitcast<u32>(e.w.z)) / Lp * e.ratio * ONE)); }
  let was = atomicLoad(&acc[slot * 20u + 19u]);
  if (put != was) { atomicAdd(&acc[c.up * 20u + 18u], put - was); atomicStore(&acc[slot * 20u + 19u], put); }
  for (var k = 0u; k < 8u; k++) {
    let Lc = halfOf(c.h, k); let Lp = halfOf(h, k);
    if (Lc > 0.0 && Lp > 0.0) { change(c.up * 20u + k, Lc / Lp * e.ratio * ONE, e.w.x, e.w.y); }
  }
}
@compute @workgroup_size(256)
fn clearK(@builtin(global_invocation_id) id: vec3u) {
  let c = id.x + id.y * 65535u * 256u;
  if (c >= arrayLength(&acc) / 20u) { return; }
  for (var k = 8u; k < 16u; k++) { atomicStore(&acc[c * 20u + k], 0); }
}
`;

const CELLS = SHARED + SHARE + /* wgsl */`
struct Chunk { start: u32, count: u32, side: f32, grid: u32, lo: vec4f, q: vec4u };
@group(0) @binding(1) var<storage, read> order: array<vec2u>;   // the frame's chunks: which, and its map's weight
@group(0) @binding(9) var<storage, read> chunks: array<Chunk>;
@group(0) @binding(2) var<storage, read> cells: array<Cell>;
@group(0) @binding(3) var<storage, read> colours: array<vec4f, 256>;
@group(0) @binding(4) var<storage, read_write> light: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> pyr: array<atomic<u32>>;
@group(0) @binding(6) var<uniform> P: Pyr;
@group(0) @binding(7) var<storage, read_write> acc: array<u32>;
// the frame's largest change of a cell's light on its pixels (of 255, as the tone step shows it), the light of the
// cells the camera is in and of all the cells drawn, the cell of that change, the cells with light
@group(0) @binding(8) var<storage, read_write> stat: array<atomic<u32>, 8>;
@group(0) @binding(10) var<uniform> mapGlow: array<vec4f, ${GLOW_ENTRIES}>;   // a uniform: the pass has all the storage buffers it may
${HEIGHT_PLACE}
var<workgroup> part: array<f32, 256>;
var<workgroup> lit: atomic<u32>;

fn project(p: vec3f) -> vec3f {   // pixel x, y and w (w <= 0: behind), as main.ts's splat
  let clip = frame.viewProj * vec4f(exact(p - frame.camHigh), 1.0);
  if (clip.w <= 0.0) { return vec3f(0.0, 0.0, -1.0); }
  let ndc = clip.xy / clip.w;
  return vec3f(vec2f(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5) * frame.screen - 0.5, clip.w);
}
// light to pixel (x, y) of buffer j, rounded at random in proportion, the same way every frame
fn add(j: u32, x: i32, y: i32, rgb: vec3f, salt: u32) {
  let s = P.size[j];
  if (x < 0 || y < 0 || x >= i32(s.x) || y >= i32(s.y)) { return; }
  let k = s.z + (u32(y) * s.x + u32(x)) * 3u;
  let u = vec3u(min(rgb * 4096.0, vec3f(2.0e8)) + vec3f(rnd(salt), rnd(salt + 1u), rnd(salt + 2u)));
  if (j == 0u) {
    if (u.r > 0u) { atomicAdd(&light[k], u.r); }
    if (u.g > 0u) { atomicAdd(&light[k + 1u], u.g); }
    if (u.b > 0u) { atomicAdd(&light[k + 2u], u.b); }
  } else {
    if (u.r > 0u) { atomicAdd(&pyr[k], u.r); }
    if (u.g > 0u) { atomicAdd(&pyr[k + 1u], u.g); }
    if (u.b > 0u) { atomicAdd(&pyr[k + 2u], u.b); }
  }
}
fn addF(i: u32, v: f32) {
  var old = atomicLoad(&stat[i]);
  loop {
    let r = atomicCompareExchangeWeak(&stat[i], old, bitcast<u32>(bitcast<f32>(old) + v));
    if (r.exchanged) { break; }
    old = r.old_value;
  }
}
// light b on one pixel, as the tone step shows it (of 255), as tiles.ts's curve
fn shown(b: f32) -> f32 {
  var o: f32;
  if (frame.tone == 0u) { o = b / (1.0 + b); }
  else if (frame.tone == 1u) { let e = b * 1.4; o = pow(max(0.0, (e * (2.51 * e + 0.03)) / (e * (2.43 * e + 0.59) + 0.14)), 0.85); }
  else { o = min(log2(1.0 + 25.0 * b) / log2(26.0), 1.4); }
  o = clamp(o, 0.0, 1.0);
  return 255.0 * select(1.055 * pow(o, 1.0 / 2.4) - 0.055, 12.92 * o, o <= 0.0031308);
}

@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let ci = wg.x + wg.y * 65535u;
  if (ci >= P.chunks) { return; }
  let oc = order[ci];
  let c = chunks[oc.x];
  let slot = c.start + min(li, c.count - 1u);
  let cell = cells[slot];
  let m = bitcast<f32>(oc.y);
  // the kept picture's part, taken off where the picture covers the cell
  var g = P.kg.y;
  if (P.kg.x > 0.0) {
    let rk = fromCam(cell.pos); let z = dot(rk, P.kf.xyz);
    if (z > 0.0 && abs(dot(rk, P.kr.xyz)) <= z * P.kr.w && abs(dot(rk, P.ku.xyz)) <= z * P.ku.w) { g += P.kg.x; }
  }
  // the remainder by bin: the light at the map's weight less D; below the rounding, nothing. Of what is left, the
  // picture's part (Dk), or all of it when that leaves only rounding, comes off at the picture's weight
  var R: array<f32, 8>;
  var total = 0.0;
  var unseen = 0.0;
  let a = slot * 20u;
  for (var k = 0u; k < 8u; k++) {
    let L = halfOf(cell.h, k) * c.lo.w;
    var r = 0.0;
    if (L > 0.0) {
      r = L * (m - f32(bitcast<i32>(acc[a + k])) / ONE);
      unseen += max(r, 0.0);
      let rr = ${ROUNDING} * m * L;
      if (!(r > rr)) { r = 0.0; }
      let kd = L * f32(bitcast<i32>(acc[a + 8u + k])) / ONE;
      if (g > 0.0 && kd > 0.0) { r = max(r - g * select(r, kd, r - kd > rr), 0.0); }
    }
    R[k] = r; total += r;
  }
  // the slider (smoke test round 7): of the light not drawn (unseen), only what passes it: the cell's light at the gate at the map's
  // weight, less the drawn stars' and the children's maps' that pass it (word 18). Spread over the bins as the light
  // not drawn is: the shares are of the cell's whole light, not by bin
  if (P.gate < 255u && total > 0.0) {
    let Lw = lightOf(cell.h) * c.lo.w;
    let through = Lw * (m * shareAt(slot, P.gate) - f32(bitcast<i32>(acc[a + 18u])) / ONE);
    let f = clamp(through / max(unseen, 1e-30), 0.0, 1.0);
    for (var k = 0u; k < 8u; k++) { R[k] *= f; }
    total *= f;
  }
  if (li >= c.count) { total = 0.0; }
  let rc = fromCam(cell.pos);
  let d2 = max(dot(rc, rc), 1e-30);
  let spx = c.side * P.fpx / sqrt(d2);
  // the cell the camera is in: left out (seen from inside, its light has no place)
  let G = c.grid;
  let corner = c.lo.xyz + vec3f(f32(cell.id / (G * G)), f32((cell.id / G) % G), f32(cell.id % G)) * c.side;
  let rin = fromCam(corner);
  let inside = all(rin <= vec3f(0.0)) && all(rin + c.side > vec3f(0.0));
  if (P.measure != 0u) {
    // the pop: how much the cell's light on its pixels (about a cell wide, two at least) changed since the frame before
    if (li < c.count) {
      let was = acc[a + 17u];
      if (was + 1u == P.frame) {
        let before = bitcast<f32>(acc[a + 16u]);
        if (before != total) {
          let px = max(2.0, spx);
          let kk = 100.0 / max(d2, 1e-12) * frame.exposure / (px * px);
          let v = abs(shown(total * kk) - shown(before * kk));
          let old = atomicMax(&stat[0], bitcast<u32>(v));
          if (bitcast<u32>(v) > old) { atomicStore(&stat[3], slot); }
        }
      }
      acc[a + 16u] = bitcast<u32>(total); acc[a + 17u] = P.frame;
      if (inside && total > 0.0) { addF(1u, total); }
    }
    part[li] = total;
    if (total > 0.0) { atomicAdd(&lit, 1u); }
    workgroupBarrier();
    for (var h = 128u; h > 0u; h >>= 1u) {
      if (li < h) { part[li] += part[li + h]; }
      workgroupBarrier();
    }
    if (li == 0u && part[0] > 0.0) { addF(2u, part[0]); atomicAdd(&stat[4], atomicLoad(&lit)); }
  }
  if (li >= c.count || total <= 0.0 || inside) { return; }
  var rgb = vec3f(1.0);
  // the cell's stars by count (map_cells.py): q0 the types' shares, of 255; q1 metallicity's and age's mean place and
  // share with a value, a half each. Zero while they have not come: then the cell's parent's, which holds the same
  // place and has come first (the maps' files are asked for parent first), up to three levels; else by bin, below
  let vsh = 16u * u32(mapGlow[524].w);
  var q0 = cell.q0; var q1 = cell.q1;
  if (P.neutral >= 4u) {
    var up = cell.up;
    for (var j = 0u; j < 3u && up != 0xffffffffu && select(((q1 >> vsh) & 0xffffu) == 0u, q0 == 0u, P.neutral == 5u); j++) {
      let pc = cells[up]; q0 = pc.q0; q1 = pc.q1; up = pc.up;
    }
  }
  if ((P.neutral == 5u && q0 != 0u) || (P.neutral == 4u && ((q1 >> vsh) & 0xffffu) != 0u)) {
    var inBox = 0.0;
    for (var k = 0u; k < P.bins; k++) { inBox += R[k] * mapGlow[512u + k].x; }
    inBox /= total;
    let gs = mapGlow[524];
    if (P.neutral == 4u) {
      let e = mapGlow[256u + ((q1 >> vsh) & 255u)];
      let has = f32((q1 >> (vsh + 8u)) & 255u) / 255.0;
      let on = e.w * inBox;
      rgb = e.rgb * (has * on * gs.x) + vec3f(has * (1.0 - on) * gs.y + (1.0 - has) * gs.z);
    } else {
      // not a colour but the light of each type, main sequence (with the few white dwarfs), subgiants, giants: the
      // tone step colours it as it does the stars, by the type with the largest share around, so a region of dwarfs
      // and giants does not come out grey (maps.ts TONE_TYPES)
      var w = vec4f(0.0);
      for (var k = 0u; k < 4u; k++) {
        let ty = mapGlow[520u + k];
        w[k] = f32((q0 >> (8u * k)) & 255u) / 255.0 * (inBox * ty.w + (1.0 - inBox) * gs.y);
      }
      rgb = vec3f(w.x + w.w, w.y, w.z);
    }
  } else if (P.neutral == 0u || (P.neutral >= 2u && P.neutral != 3u)) {
    rgb = vec3f(0.0);
    let B = P.bins;
    for (var k = 0u; k < B; k++) {
      let L = R[k];
      let i = (k * 256u + 128u) / B;
      if (P.neutral == 0u) { rgb += L * colours[i].rgb; }
      else { let g = mapGlow[i]; rgb += L * (colours[i].rgb * g.w + g.rgb); }
    }
    rgb /= total;
  } else if (P.neutral == 3u) {
    rgb = mapGlow[u32(round(heightPlace(cell.pos) * 255.0))].rgb;
  }
  let col = rgb * (total * 100.0 / d2 * frame.exposure);
  let s = project(cell.pos);
  if (s.z <= 0.0) { return; }
  let K = P.levels;
  let lv = i32(round(log2(max(spx, 1e-6))));
  let salt = pcg(slot * 977u);
  if (lv > i32(K)) {
    // wide: over the angle it covers, in the coarsest buffer, smoothly to nothing at its edge
    let sc = 1.0 / f32(1u << K);
    let q = (s.xy + 0.5) * sc - 0.5;
    let Rw = min(0.6 * spx * sc, ${WIDE}.0);
    let lo = vec2i(ceil(q - Rw)); let hi = vec2i(floor(q + Rw));
    var sum = 0.0;
    for (var y = lo.y; y <= hi.y; y++) { for (var x = lo.x; x <= hi.x; x++) {
      let t = 1.0 - dot(vec2f(f32(x), f32(y)) - q, vec2f(f32(x), f32(y)) - q) / (Rw * Rw);
      if (t > 0.0) { sum += t * t; }
    } }
    if (sum <= 0.0) { return; }
    let sz = P.size[K];
    for (var y = max(lo.y, 0); y <= min(hi.y, i32(sz.y) - 1); y++) { for (var x = max(lo.x, 0); x <= min(hi.x, i32(sz.x) - 1); x++) {
      let t = 1.0 - dot(vec2f(f32(x), f32(y)) - q, vec2f(f32(x), f32(y)) - q) / (Rw * Rw);
      if (t > 0.0) { add(K, x, y, col * (t * t / sum), salt + u32(y * 131 + x) * 3u); }
    } }
    return;
  }
  let j = u32(max(lv, 1));   // two pixels a side at least
  let q = (s.xy + 0.5) / f32(1u << j) - 0.5;
  let sz = P.size[j];
  if (q.x < -1.0 || q.y < -1.0 || q.x > f32(sz.x) || q.y > f32(sz.y)) { return; }
  let f0 = floor(q); let f = q - f0;
  let x = i32(f0.x); let y = i32(f0.y);
  add(j, x, y, col * ((1.0 - f.x) * (1.0 - f.y)), salt);
  add(j, x + 1, y, col * (f.x * (1.0 - f.y)), salt + 7u);
  add(j, x, y + 1, col * ((1.0 - f.x) * f.y), salt + 13u);
  add(j, x + 1, y + 1, col * (f.x * f.y), salt + 19u);
}
`;

// each buffer from the coarsest, its own light plus the coarser one's enlarged, as floats in place; then the finest
// into the frame's light buffer
const COLLAPSE = SHARED + /* wgsl */`
struct Lv { j: u32, p0: u32, p1: u32, p2: u32 };
@group(0) @binding(0) var<uniform> P: Pyr;
@group(0) @binding(1) var<storage, read_write> pyr: array<u32>;
@group(0) @binding(2) var<storage, read_write> light: array<u32>;
@group(0) @binding(3) var<uniform> L: Lv;
fn at(j: u32, x: i32, y: i32) -> vec3f {
  let s = P.size[j];
  let k = s.z + (u32(clamp(y, 0, i32(s.y) - 1)) * s.x + u32(clamp(x, 0, i32(s.x) - 1))) * 3u;
  return vec3f(bitcast<f32>(pyr[k]), bitcast<f32>(pyr[k + 1u]), bitcast<f32>(pyr[k + 2u]));
}
// buffer j's light at pixel (x, y) of the buffer twice as fine: a quarter of it to each of the four, so it adds up
fn up(j: u32, x: i32, y: i32) -> vec3f {
  let q = vec2f(f32(x), f32(y)) * 0.5 - 0.25;
  let f0 = floor(q); let f = q - f0;
  let a = i32(f0.x); let b = i32(f0.y);
  return mix(mix(at(j, a, b), at(j, a + 1, b), f.x), mix(at(j, a, b + 1), at(j, a + 1, b + 1), f.x), f.y) * 0.25;
}
@compute @workgroup_size(256)
fn collapse(@builtin(global_invocation_id) id: vec3u) {
  let j = L.j; let s = P.size[j];
  if (id.x >= s.x * s.y) { return; }
  let k = s.z + id.x * 3u;
  var v = vec3f(f32(pyr[k]), f32(pyr[k + 1u]), f32(pyr[k + 2u]));
  if (j < P.levels) { v += up(j + 1u, i32(id.x % s.x), i32(id.x / s.x)); }
  pyr[k] = bitcast<u32>(v.x); pyr[k + 1u] = bitcast<u32>(v.y); pyr[k + 2u] = bitcast<u32>(v.z);
}
@compute @workgroup_size(256)
fn finish(@builtin(global_invocation_id) id: vec3u) {
  let s = P.size[0];
  if (id.x >= s.x * s.y) { return; }
  let v = up(1u, i32(id.x % s.x), i32(id.x / s.x));
  let k = id.x * 3u;
  // rounded by a fixed pattern over the pixels, so a still picture does not shimmer
  let d = rnd(pcg(id.x));
  light[k] += u32(v.x + d); light[k + 1u] += u32(v.y + d); light[k + 2u] += u32(v.z + d);
}
`;

/** A picture the maps are drawn into: its frame uniform, its light buffer, its size and the focal length in pixels. */
export type Target = { frame: GPUBuffer; light: GPUBuffer; w: number; h: number; fpx: number };
/** The kept picture, for the maps: its camera's axes, the tangents of its half-view (margin in), and its weight where it
 *  covers a cell and everywhere. */
export type KeptView = { r: number[]; u: number[]; f: number[]; tanX: number; tanY: number; foot: number; all: number };

export function createLightMap(device: GPUDevice, common: string, pool: Pool, colours: GPUBuffer) {
  const compute = (code: string, entryPoint: string) =>
    device.createComputePipeline({ layout: "auto", compute: { module: device.createShaderModule({ code }), entryPoint } });
  const cellsPipe = compute(common + CELLS, "main");
  const changes = device.createShaderModule({ code: CHANGES });
  const changePipe = (entryPoint: string) => device.createComputePipeline({ layout: "auto", compute: { module: changes, entryPoint } });
  const pagePipe = changePipe("page"), kidPipe = changePipe("kid"), clearPipe = changePipe("clearK");
  // the frame's numbers from the cells' pass (stat), read back a frame or two late
  const stat = device.createBuffer({ label: "lightmap", size: 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  const reads = Array.from({ length: 4 }, () => ({ buf: device.createBuffer({ label: "lightmap", size: 32, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), busy: false }));
  let frameNo = 1, dtNow = 1 / 60;
  let changeBG: { version: number; page: (GPUBindGroup | null)[]; kid: GPUBindGroup | null; clear: GPUBindGroup | null } = { version: -1, page: [], kid: null, clear: null };
  // one layout for both entries of COLLAPSE: each leaves a binding unused, which an automatic layout would drop
  const kinds: GPUBufferBindingType[] = ["uniform", "storage", "storage", "uniform"];
  const collapseLayout = device.createBindGroupLayout({ entries: kinds.map((type, binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type } })) });
  const collapseModule = device.createShaderModule({ code: COLLAPSE });
  const piped = (entryPoint: string) => device.createComputePipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [collapseLayout] }), compute: { module: collapseModule, entryPoint } });
  const collapsePipe = piped("collapse"), finishPipe = piped("finish");
  const levelBufs = Array.from({ length: LEVELS + 1 }, (_, j) => {
    const b = device.createBuffer({ label: "lightmap", size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(b, 0, new Uint32Array([j, 0, 0, 0]));
    return b;
  });
  type Own = { light: GPUBuffer; w: number; h: number; pyr: GPUBuffer; uni: GPUBuffer; sizes: number[][]; version: number;
    cellsBG: GPUBindGroup; collapseBG: GPUBindGroup[]; finishBG: GPUBindGroup; table: GPUBuffer };
  const own = new Map<GPUBuffer, Own>();   // by the frame uniform it is drawn with
  const entries = (b: Record<number, GPUBuffer>) => Object.entries(b).map(([k, buffer]) => ({ binding: Number(k), resource: { buffer } }));
  const noGlow = device.createBuffer({ label: "lightmap", size: GLOW_ENTRIES * 16, usage: GPUBufferUsage.UNIFORM });
  function setUp(t: Target, table: GPUBuffer): Own {
    let o = own.get(t.frame);
    const c = pool.cells;
    if (o && o.light === t.light && o.w === t.w && o.h === t.h && o.version === c.version && o.table === table) return o;
    if (!o || o.w !== t.w || o.h !== t.h) {
      o?.pyr.destroy();
      const sizes = [[t.w, t.h, 0]];
      let words = 0;
      for (let j = 1; j <= LEVELS; j++) {
        const w = Math.ceil(t.w / 2 ** j), h = Math.ceil(t.h / 2 ** j);
        sizes.push([w, h, words]); words += w * h * 3;
      }
      const pyr = device.createBuffer({ label: "lightmap", size: words * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      const uni = o?.uni ?? device.createBuffer({ label: "lightmap", size: 96 + (LEVELS + 1) * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      o = { light: t.light, w: t.w, h: t.h, pyr, uni, sizes, version: -1 } as Own;
    }
    o.light = t.light; o.version = c.version; o.table = table;
    o.cellsBG = device.createBindGroup({ layout: cellsPipe.getBindGroupLayout(0), entries: entries({ 0: t.frame, 1: c.list, 2: c.buffer, 3: colours, 4: t.light, 5: o.pyr, 6: o.uni, 7: c.acc, 8: stat, 9: c.chunks, 10: table }) });
    o.collapseBG = levelBufs.map((lb) => device.createBindGroup({ layout: collapseLayout, entries: entries({ 0: o!.uni, 1: o!.pyr, 2: t.light, 3: lb }) }));
    o.finishBG = device.createBindGroup({ layout: collapseLayout, entries: entries({ 0: o.uni, 1: o.pyr, 2: t.light, 3: levelBufs[0] }) });
    own.set(t.frame, o);
    return o;
  }
  const dispatch2 = (cp: GPUComputePassEncoder, n: number) => cp.dispatchWorkgroups(Math.min(n, 65535), Math.ceil(n / 65535));
  return {
    /** Once a frame, before any picture is drawn: the frame's changes into D and Dk (tiles.ts, takeDeltas). */
    apply(enc: GPUCommandEncoder) {
      const d = pool.takeDeltas(), c = pool.cells;
      if (!d.dropK && !d.nKids && !d.slabs.some((x) => x.n)) return;
      if (changeBG.version !== d.version) changeBG = { version: d.version, page: [], kid: null, clear: null };
      const cp = enc.beginComputePass();
      if (d.dropK) {
        changeBG.clear ??= device.createBindGroup({ layout: clearPipe.getBindGroupLayout(0), entries: entries({ 3: c.acc }) });
        cp.setPipeline(clearPipe); cp.setBindGroup(0, changeBG.clear);
        const n = Math.ceil(c.acc.size / 80 / 256);
        cp.dispatchWorkgroups(Math.min(n, 65535), Math.ceil(n / 65535));
      }
      cp.setPipeline(pagePipe);
      d.slabs.forEach((x, k) => {
        if (!x.n || !x.list) return;
        changeBG.page[k] ??= device.createBindGroup({ layout: pagePipe.getBindGroupLayout(0), entries: entries({ 0: x.list, 1: x.stars, 2: c.buffer, 3: c.acc }) });
        cp.setBindGroup(0, changeBG.page[k]!);
        dispatch2(cp, x.n * 32);
      });
      if (d.nKids) {
        changeBG.kid ??= device.createBindGroup({ layout: kidPipe.getBindGroupLayout(0), entries: entries({ 2: c.buffer, 3: c.acc, 4: d.kids }) });
        cp.setPipeline(kidPipe); cp.setBindGroup(0, changeBG.kid);
        dispatch2(cp, d.nKids);
      }
      cp.end();
    },
    /** The levels below the full-size buffer for a picture: the coarsest a pixel of about COARSEST. */
    levels: (fpx: number) => Math.max(1, Math.min(LEVELS, Math.round(Math.log2(fpx * COARSEST)))),
    /** The maps' light into the target's light buffer, in a pass of its own: of the tiles in view, or of every tile
     *  (whole, the black holes' pictures of the sky all round). */
    /** The frame's time step, for the pop read back. */
    set dt(v: number) { dtNow = v; },
    encode(enc: GPUCommandEncoder, t: Target, whole: boolean, neutral: boolean | MapGlow, timing?: GPUComputePassTimestampWrites, kept?: KeptView) {
      const c = pool.cells, n = whole ? c.all : c.inView;
      if (!n) {   // no light left to draw (every star drawn): nothing to add, but the timestamps still close
        if (timing) enc.beginComputePass({ timestampWrites: timing }).end();
        return;
      }
      const glow = typeof neutral === "object" ? neutral : null, o = setUp(t, glow?.table ?? noGlow), K = this.levels(t.fpx);
      const u = new ArrayBuffer(96 + (LEVELS + 1) * 16), uu = new Uint32Array(u), uf = new Float32Array(u);
      // the frame's own picture measures the maps' pop and the camera's cell; the black holes' do not
      const measure = !whole, read = measure ? reads.find((x) => !x.busy) : undefined;
      uu[0] = K; uu[1] = glow ? (glow.height ? 3 : glow.cells === "value" ? 4 : glow.cells === "type" ? 5 : 2) : neutral ? 1 : 0; uf[2] = t.fpx; uu[3] = pool.trees[0].index.bins; uu[4] = n;
      uu[5] = measure ? 1 : 0; uu[6] = measure ? ++frameNo : 0; uu[7] = pool.gate;
      if (kept) { uf.set([...kept.r, kept.tanX, ...kept.u, kept.tanY, ...kept.f, 0, kept.foot, kept.all, 0, 0], 8); }
      if (measure) enc.clearBuffer(stat);
      o.sizes.forEach((s, j) => uu.set([s[0], s[1], s[2], 0], 24 + j * 4));
      device.queue.writeBuffer(o.uni, 0, u);
      const used = o.sizes[K][2] + o.sizes[K][0] * o.sizes[K][1] * 3;
      enc.clearBuffer(o.pyr, 0, used * 4);
      const cp = enc.beginComputePass(timing ? { timestampWrites: timing } : {});
      cp.setPipeline(cellsPipe); cp.setBindGroup(0, o.cellsBG);
      cp.dispatchWorkgroups(Math.min(n, 65535), Math.ceil(n / 65535));
      cp.setPipeline(collapsePipe);
      for (let j = K; j >= 1; j--) { cp.setBindGroup(0, o.collapseBG[j]); cp.dispatchWorkgroups(Math.ceil(o.sizes[j][0] * o.sizes[j][1] / 256)); }
      cp.setPipeline(finishPipe); cp.setBindGroup(0, o.finishBG); cp.dispatchWorkgroups(Math.ceil(t.w * t.h / 256));
      cp.end();
      if (read) {
        read.busy = true;
        enc.copyBufferToBuffer(stat, 0, read.buf, 0, 32);
        const dt = dtNow;
        queueMicrotask(() => device.queue.onSubmittedWorkDone().then(() => read.buf.mapAsync(GPUMapMode.READ)).then(() => {
          const u = new Uint32Array(read.buf.getMappedRange().slice(0)), f = new Float32Array(u.buffer);
          read.buf.unmap(); read.busy = false;
          pool.mapsSaw(f[0] / 60 / Math.max(Math.min(dt, 0.1), 1 / 240), u[3], f[2] > 0 ? f[1] / f[2] : 0, u[4]);
        }).catch(() => { read.busy = false; }));
      }
    },
  };
}
