# Stars by certainty byte (the top byte of a star's packed word) in the Light file and in the Measured and Estimated
# tile trees, for the Stars control's counts (stars-control.ts): the tiles' index keeps no count by certainty.
# Usage: uv run --with numpy python qhist.py <stars.bin> <stars-build dir> <out.json>
import sys, struct, json
import numpy as np

light, build, out_path = sys.argv[1:4]
# Light: 16-byte records, the certainty byte last
out = {"light": np.bincount(np.memmap(light, np.uint8, "r")[15::16], minlength=256).tolist()}
for tree in ("v", "e"):
    d = f"{build}/{tree}/"
    b = open(d + "index.bin", "rb").read()
    u = lambda o: struct.unpack_from("<I", b, o)[0]
    head, tb, nt = u(8), u(12), u(20)
    paths, h = [], np.zeros(256, np.int64)
    for i in range(nt):
        o = head + i * tb
        parent, octant = u(o), b[o + 4]
        paths.append("r" if parent == 0xFFFFFFFF else paths[parent] + str(octant))
        count, mb = u(o + 8), u(o + 84)
        if count == 0:
            continue
        m = np.memmap(d + paths[i] + ".bin", np.uint32, "r", offset=mb, shape=(count * 4,))
        h += np.bincount(m[3::4] >> 24, minlength=256)
    out[tree] = h.tolist()
    print(tree, int(h.sum()), flush=True)
json.dump(out, open(out_path, "w"))
