// Pictures of the Local Group's galaxies whose stars the atlas does not draw (owner, 2026-12-27: "try a few but only ones
// we have no stars for", then "that looks really good ... do all you can"): each wears the Digitized Sky Survey's
// picture of it (viewer/galpics.py made them: the Milky Way's stars and the sky taken out, the edge faded to black;
// pictures/galaxies.json lists them). The picture is the galaxy as seen from Earth; how it is laid on the galaxy's shape:
//   a disc (Andromeda, Triangulum, NGC 3109): on the disc's plane, each point of the plane taking the picture's pixel
//     that lies on the line from the Sun through it. From the Sun's side it is the photograph exactly; from elsewhere it
//     is the photograph stretched back onto the plane (by 1 / cos of the tilt across the line of nodes), and it fades
//     as the disc turns edge on. It ends at the disc's radius: what the photograph shows past it, seen at a slant, is
//     the disc's thickness and halo, which the plane cannot hold
//   an ellipsoid (the rest): a card facing the camera, its picture's long and short axes stretched to the ellipsoid's
//     outline from there, so from Earth it is the photograph and from elsewhere the same light in the shape the atlas
//     gives the galaxy (owner: "its fine if they are 2d sprites")
// Added to the sky after the tone map, as the planets are: black adds nothing. It fades in once the picture is some
// pixels across and the glow (structures.ts) gives way to it as it does.
import LOCAL_GROUP from "./localgroup.json";
import MANIFEST from "./pictures/galaxies.json";

const URLS = import.meta.glob("./pictures/galaxy-*.jpg", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

type V3 = [number, number, number];
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm3 = (a: V3): V3 => mul3(a, 1 / (len3(a) || 1));
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// the field each picture covers, degrees across (galpics.py's fov), and its edge, the galaxy's ellipse (arcmin)
// and how bright it gets (peak, 0 to 1): a faint one (IC 1613, Leo A) leaves more of the glow
type Entry = { name: string; file: string; fov: number; a: number; peak: number };
const PICTURES = (MANIFEST as Entry[]).map((m) => ({ ...m, url: URLS[`./pictures/${m.file}`] })).filter((p) => p.url);
// the picture fades in as its galaxy's ellipse grows from FADE_PX[0] to FADE_PX[1] CSS pixels in radius
const FADE_PX = [3, 10];
// and the glow gives way to a bright one down to this share; to a picture peaking under BRIGHT, less
const GLOW_LEFT = 0.35, BRIGHT = 0.5;

// the north celestial pole in the atlas's frame (galactic: l 122.932, b 27.128)
const NCP: V3 = (() => { const l = 122.93192 * Math.PI / 180, b = 27.12825 * Math.PI / 180; return [Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)]; })();

type Galaxy = { name: string; c: V3; axes: V3[]; disc: boolean; d: number; size: number };
type Ctx = {
  device: GPUDevice; format: GPUTextureFormat;
  camPos: () => V3; basis: () => { f: V3; r: V3; u: V3 }; fov: () => number;
  width: () => number; height: () => number;   // CSS pixels
  on: () => boolean;                           // the galaxies layer is shown
};

const SHADER = /* wgsl */`
struct Pic {
  rel: vec4f,      // camera to the galaxy's centre, pc; w: how much of the picture shows
  sun: vec4f,      // Sun to the centre, pc; w: 1 laid on a disc, 0 a card
  los: vec4f,      // from the Sun toward the centre; w: tan of half the field
  east: vec4f,
  north: vec4f,    // w: a disc's radius, pc
  corner: array<vec4f, 4>,   // the picture's corners from the centre, pc: top left, top right, bottom right, bottom left
};
struct View { r: vec4f, u: vec4f, f: vec4f, screen: vec4f };   // camera axes; screen: tan(fov/2), aspect
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> pic: Pic;
@group(0) @binding(2) var tex: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;

struct VOut { @builtin(position) pos: vec4f, @location(0) off: vec3f, @location(1) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) v: u32) -> VOut {
  let k = array<u32, 6>(0u, 1u, 2u, 0u, 2u, 3u)[v];
  let uv = array<vec2f, 4>(vec2f(0, 0), vec2f(1, 0), vec2f(1, 1), vec2f(0, 1))[k];
  let off = pic.corner[k].xyz;
  let p = pic.rel.xyz + off;
  let z = dot(p, view.f.xyz);
  var o: VOut;
  o.pos = vec4f(dot(p, view.r.xyz) / (view.screen.x * view.screen.y), dot(p, view.u.xyz) / view.screen.x, z - 1e-3, z);
  o.off = off; o.uv = uv;
  return o;
}
@fragment fn fs(in: VOut) -> @location(0) vec4f {
  var uv = in.uv;
  var edge = 1.0;
  if (pic.sun.w > 0.5) {
    // the disc ends at its radius: light the photograph shows past it is the disc's thickness and halo, seen at a slant
    edge = 1.0 - smoothstep(0.85, 1.1, length(in.off) / pic.north.w);
    // the pixel on the line from the Sun through this point of the disc (the picture's tangent-plane projection)
    let q = pic.sun.xyz + in.off;
    let z = dot(q, pic.los.xyz);
    uv = vec2f(0.5 - dot(q, pic.east.xyz) / z / (2.0 * pic.los.w), 0.5 - dot(q, pic.north.xyz) / z / (2.0 * pic.los.w));
  }
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { discard; }
  // a little off the black, so the picture's compression leaves no blocks on the sky
  let c = max(textureSample(tex, samp, uv).rgb - vec3f(0.012), vec3f(0.0)) / 0.988;
  return vec4f(c * pic.rel.w * edge, 0.0);
}`;

export function createGalaxyPictures(ctx: Ctx) {
  let off = false;   // mw.galpics.shown = false (the console, for checks): the glow alone
  const gals = (LOCAL_GROUP as unknown as { galaxies: Galaxy[] }).galaxies;
  const { device } = ctx;
  const mod = device.createShaderModule({ code: SHADER });
  const pipe = device.createRenderPipeline({
    layout: "auto",
    vertex: { module: mod, entryPoint: "vs" },
    fragment: { module: mod, entryPoint: "fs", targets: [{ format: ctx.format, blend: {
      color: { srcFactor: "one", dstFactor: "one", operation: "add" },
      alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" } } }] },
    primitive: { topology: "triangle-list" },
  });
  const viewBuf = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const samp = device.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear" });
  const PIC = 144;   // bytes per Pic
  const items = PICTURES.filter((p) => gals.some((x) => x.name === p.name)).map((p) => {
    const g = gals.find((x) => x.name === p.name)!;
    const los = norm3(g.c), north = norm3(sub3(NCP, mul3(los, dot3(NCP, los)))), east = cross3(north, los);
    // how far the picture's light reaches, in the glow's outline (the half-light ellipsoid; a disc's own radius)
    const reach = Math.max(1, 0.8 * p.a / (len3(g.axes[0]) / g.d * 180 / Math.PI * 60));
    return { p, g, los, north, east, reach, buf: device.createBuffer({ size: PIC, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
      bg: null as GPUBindGroup | null, w: 0, loading: false };
  });
  const weights = new Map<string, number>();

  async function load(it: (typeof items)[number]) {
    it.loading = true;
    try {
      const blob = await (await fetch(it.p.url)).blob();
      const full = await createImageBitmap(blob);
      const n = full.width, levels = Math.floor(Math.log2(n)) + 1;
      const tex = device.createTexture({ size: [n, n], format: "rgba8unorm", mipLevelCount: levels,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
      for (let l = 0; l < levels; l++) {
        const s = Math.max(1, n >> l);
        const img = l ? await createImageBitmap(blob, { resizeWidth: s, resizeHeight: s, resizeQuality: "high" }) : full;
        device.queue.copyExternalImageToTexture({ source: img }, { texture: tex, mipLevel: l }, [s, s]);
        if (l) img.close();   // copied: its decoded pixels need not wait for the collector (a phone's memory)
      }
      full.close();
      it.bg = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: viewBuf } }, { binding: 1, resource: { buffer: it.buf } },
        { binding: 2, resource: tex.createView() }, { binding: 3, resource: samp }] });
    } catch { /* the glow stays */ }
  }

  // before the frame's render pass: which pictures show, how much, and where their corners are
  function update() {
    weights.clear();
    if (off || !ctx.on()) { for (const it of items) it.w = 0; return; }
    const cam = ctx.camPos(), { r, u, f } = ctx.basis(), th = Math.tan(ctx.fov() / 2);
    const focal = ctx.height() / 2 / th;
    device.queue.writeBuffer(viewBuf, 0, new Float32Array([...r, 0, ...u, 0, ...f, 0, th, ctx.width() / Math.max(1, ctx.height()), 0, 0]));
    for (const it of items) {
      const { g, p, los, north, east } = it;
      const rel = sub3(g.c, cam), d = len3(rel), view = mul3(rel, 1 / d);
      const R = g.d * p.a / 60 * Math.PI / 180;          // its ellipse's semi-major axis, pc
      let w = d > R ? smooth(FADE_PX[0], FADE_PX[1], focal * R / d) : 1;
      const T = Math.tan(p.fov / 2 * Math.PI / 180);
      const sky: [number, number, number, number][] = [[T, T, 0, 0], [-T, T, 1, 0], [-T, -T, 1, 1], [T, -T, 0, 1]];   // east, north
      let corners: V3[];
      if (g.disc) {
        // the disc's plane, through its centre; each corner where the line from the Sun through it meets the plane
        const nrm = norm3(g.axes[2]);
        w *= smooth(0.06, 0.3, Math.abs(dot3(nrm, view)));
        corners = sky.map(([e, n]) => {
          const ray = add3(los, add3(mul3(east, e), mul3(north, n)));
          return sub3(mul3(ray, dot3(g.c, nrm) / dot3(ray, nrm)), g.c);
        });
      } else {
        // a card facing the camera: the picture's long and short axes on the sky stretched to the ellipsoid's outline
        const [A, B] = g.axes, a = len3(A), b = len3(B), m = mul3(A, 1 / a), q = mul3(B, 1 / b);
        const reach = (t: V3) => Math.sqrt(g.axes.reduce((s, x) => s + dot3(x, t) ** 2, 0));
        let t1 = sub3(m, mul3(view, dot3(m, view)));
        if (len3(t1) < 1e-3) t1 = sub3(q, mul3(view, dot3(q, view)));
        t1 = norm3(t1);
        const t2 = norm3(sub3(sub3(q, mul3(view, dot3(q, view))), mul3(t1, dot3(q, t1))));
        const k1 = reach(t1) / a, k2 = reach(t2) / b;
        corners = sky.map(([e, n]) => {
          const s = add3(mul3(east, e * g.d), mul3(north, n * g.d));   // the corner's offset on the sky, pc
          return add3(mul3(t1, dot3(s, m) * k1), mul3(t2, dot3(s, q) * k2));
        });
      }
      it.w = w;
      if (w <= 0.002) continue;
      if (!it.bg) { if (!it.loading) void load(it); continue; }
      weights.set(g.name, w);
      device.queue.writeBuffer(it.buf, 0, new Float32Array([...rel, w, ...g.c, g.disc ? 1 : 0, ...los, T, ...east, 0, ...north, g.size,
        ...corners.flatMap((c) => [...c, 0])]));
    }
  }
  // in the frame's render pass, right after the tone map: added to the sky, under the stars
  function draw(rp: GPURenderPassEncoder) {
    for (const it of items) if (it.w > 0.002 && it.bg) { rp.setPipeline(pipe); rp.setBindGroup(0, it.bg); rp.draw(6); }
  }
  // for structures.ts: how much of a galaxy's picture shows (0 to 1), how much of its glow is left beside it, and how far
  // the picture reaches in its outline; null without a picture
  const byName = new Map(items.map((it) => [it.g.name, it]));
  function pictured(name: string) {
    const w = weights.get(name); if (!w) return null;
    const it = byName.get(name)!;
    return { w, glow: 1 - (1 - GLOW_LEFT) * w * Math.min(1, it.p.peak / BRIGHT), reach: it.reach };
  }
  return { update, draw, pictured, set shown(v: boolean) { off = !v; } };
}
