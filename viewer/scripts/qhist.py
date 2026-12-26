# Prototype helper (picks-1.4): stars by certainty byte in each tile tree, for ?ctl. Usage: uv run python qhist.py <stars-build dir> <out.json>
import sys, struct, json, numpy as np, os
B = sys.argv[1]; out = {}
for tree in ("v", "e"):
    d = f"{B}/{tree}/"; b = open(d + "index.bin", "rb").read()
    u = lambda o: struct.unpack_from("<I", b, o)[0]
    head, tb, nt = u(8), u(12), u(20)
    paths = []; h = np.zeros(256, np.int64)
    for i in range(nt):
        o = head + i * tb; parent = u(o); octant = b[o + 4]
        paths.append("r" if parent == 0xffffffff else paths[parent] + str(octant))
        count = u(o + 8); mb = u(o + 84)
        if count == 0: continue
        m = np.memmap(d + paths[i] + ".bin", np.uint32, "r", offset=mb, shape=(count * 4,))
        h += np.bincount(m[3::4] >> 24, minlength=256)
        if i % 2000 == 0: print(tree, i, nt, int(h.sum()), flush=True)
    out[tree] = h.tolist(); print(tree, int(h.sum()), flush=True)
json.dump(out, open(sys.argv[2], "w"))
