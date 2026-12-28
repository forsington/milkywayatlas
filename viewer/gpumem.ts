// #100: the GPU memory the page holds, counted by label as it makes and destroys buffers and textures, for the netlog's
// heartbeat and the checks (mw.gpuMem); bind groups named for the buffers they bind, so an error names them; and
// buffers made in error scopes (checkedBuffer). Firefox's WebGPU ran out of memory on the owner's Mac (2026-12-23)
// where Chrome's had not yet, and every pass bound to the buffer it could not make stopped: the stars froze
const BPP: Record<string, number> = { rgba16float: 8, rgba32float: 16, rg32float: 8, r32float: 4, r32uint: 4, depth32float: 4, rg8unorm: 2, r8unorm: 1 };

// A phone's memory (the owner's iPhone, 2026-12-28: Full's Galaxy view reloaded the page, Measured too after longer).
// iOS ends a tab at about 1 to 1.5 GB in all, less on older phones; Full held 1.65 GB on the GPU and 1 GB of arrays in
// Edge's phone emulation. A phone is a touch screen whose shorter side is a phone's (an iPad is not); ?mem=phone or
// ?mem=desk says which, for the checks. On a phone the stars' pool, the maps' cells and the star budget are capped
// (tiles.ts, main.ts), and the frame is drawn at no more than 2 device pixels a CSS pixel
const memAsked = new URLSearchParams(location.search).get("mem");
export const PHONE_MEM = memAsked === "phone" || (memAsked !== "desk" && matchMedia("(pointer: coarse)").matches
  && Math.min(screen.width, screen.height) <= 600);
/** Device pixels a CSS pixel for the stars' frame: the screen's, at most 2 on a phone. At 3 an iPhone's 390 x 844 is
 *  1170 x 2532, and each buffer the size of the frame takes 2.25 times what it does at 2: the light and the kept
 *  picture, 12 bytes a pixel each (71 MB at 3, 32 MB at 2), the value maps' 16 while they are on, and the canvas's own.
 *  A laptop's screen draws at 2 too. */
export const renderDpr = () => { const d = window.devicePixelRatio || 1; return PHONE_MEM ? Math.min(d, 2) : d; };

export type GpuMem = { readonly bytes: number; readonly peak: number; byLabel(): Record<string, number> };

export function trackGpu(device: GPUDevice): GpuMem {
  let bytes = 0, peak = 0;
  const by = new Map<string, number>();
  const add = (label: string, n: number) => {
    bytes += n; peak = Math.max(peak, bytes);
    by.set(label, (by.get(label) ?? 0) + n);
  };
  const watch = <T extends { destroy(): void }>(o: T, label: string, n: number): T => {
    add(label, n);
    const destroy = o.destroy.bind(o);
    let gone = false;
    o.destroy = () => { if (!gone) { gone = true; add(label, -n); } destroy(); };
    return o;
  };
  const buffer = device.createBuffer.bind(device), texture = device.createTexture.bind(device);
  device.createBuffer = (d: GPUBufferDescriptor) => watch(buffer(d), d.label || "?", d.size);
  device.createTexture = (d: GPUTextureDescriptor) => {
    const s = d.size as number[] | GPUExtent3DDict, [w, h, z] = Array.isArray(s) ? [s[0], s[1] ?? 1, s[2] ?? 1]
      : [(s as GPUExtent3DDict).width, (s as GPUExtent3DDict).height ?? 1, (s as GPUExtent3DDict).depthOrArrayLayers ?? 1];
    // every mip level counted: a full chain is a third more than its first level
    let n = 0;
    for (let l = 0; l < (d.mipLevelCount ?? 1); l++) n += Math.max(1, w >> l) * Math.max(1, h >> l) * (d.dimension === "3d" ? Math.max(1, z >> l) : z);
    return watch(texture(d), d.label || "?", n * (BPP[d.format] ?? 4) * (d.sampleCount ?? 1));
  };
  // a bind group without a label of its own is named for its buffers, so an error about it says what it binds
  const group = device.createBindGroup.bind(device);
  device.createBindGroup = (d: GPUBindGroupDescriptor) => {
    if (d.label) return group(d);
    const names = new Set<string>();
    for (const e of d.entries) { const r = e.resource as GPUBufferBinding; if (r && "buffer" in r && r.buffer?.label) names.add(r.buffer.label); }
    return group(names.size ? { ...d, label: [...names].join(", ") } : d);
  };
  return {
    get bytes() { return bytes; },
    get peak() { return peak; },
    byLabel() {
      const o: Record<string, number> = {};
      for (const [k, v] of [...by].sort((a, b) => b[1] - a[1])) if (v >= 1 << 20) o[k] = Math.round(v / (1 << 20));
      return o;
    },
  };
}

/** A buffer made inside error scopes: ok is false once the GPU says it could not make it (out of memory, or larger than
 *  it allows); such a buffer is destroyed, and its maker must not use it. Nothing is bound to it before ok is true, so
 *  no pass is left reading an invalid buffer (what froze the stars). */
export function checkedBuffer(device: GPUDevice, d: GPUBufferDescriptor): { buf: GPUBuffer; ok: Promise<boolean> } {
  device.pushErrorScope("out-of-memory");
  device.pushErrorScope("validation");
  const buf = device.createBuffer(d);
  const v = device.popErrorScope(), m = device.popErrorScope();
  const ok = Promise.all([v, m]).then(([a, b]) => {
    if (!a && !b) return true;
    console.warn(`no GPU buffer "${d.label}" of ${Math.round(d.size / 1048576)} MiB: ${(a ?? b)!.message}`);
    buf.destroy();
    return false;
  }, () => false);
  return { buf, ok };
}
