// node --test scripts/star-exposure.test.mjs (Node 24, no GPU or catalogue needed)
import assert from "node:assert/strict";
import test from "node:test";
import { skyDimming } from "../star.ts";

const dim = (x, y, r = 361) => skyDimming(x, y, r, 1600, 1000);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `expected ${b}, got ${a}`);

test("turning away from the nearby Sun restores the sky (#110)", () => {
  close(dim(800, 500), 0.95);
  close(dim(1600, 500), 0.95 / 2);
  close(dim(1600, 1000), 0.95 / 4);
  assert.equal(dim(1600 + 361, 500), 0);
  assert.equal(dim(-300, -300), 0); // bounding box still crosses the corner
  assert.equal(dim(800, -900), 0);
});

test("exposure fades continuously at either edge and scales with the viewport", () => {
  let previous = 0;
  for (let x = -360; x <= 360; x += 10) {
    const d = dim(x, 500);
    assert.ok(d > previous);
    close(d, dim(1600 - x, 500));
    close(d, skyDimming(x * 2, 1000, 722, 3200, 2000));
    previous = d;
  }
});

test("the sky darkens gradually on the way in, even on a narrow screen", () => {
  assert.equal(dim(800, 500, 12), 0);
  close(dim(800, 500, 60), 0.95 / 2);
  // no step of a tenth nearer takes more than a tenth of the sky's light
  for (let r = 12; r < 400; r *= 1.1) assert.ok(dim(800, 500, r * 1.1) - dim(800, 500, r) < 0.1);
  close(dim(800, 500, 2000), 0.95);
  close(skyDimming(200, 500, 361, 400, 1000), 0.95);
});
