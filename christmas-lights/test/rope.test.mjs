import assert from "node:assert/strict";
import test from "node:test";
import { cableLength, sagOf, sampleSpan } from "../js/catenary.js";
import { resolveOutside } from "../js/collide.js";
import {
  buildChain,
  hookPosition,
  meanTargetError,
  refreshChain,
  shouldSettle,
  stepRope,
} from "../js/rope.js";

const pins = [
  { x: 0, y: 1.5, z: 0.3, nx: 0, ny: 0, nz: 1 },
  { x: 2, y: 1.5, z: 0.3, nx: 0, ny: 0, nz: 1 },
];

function hooksOf(list) {
  return list.map((pin) => hookPosition(pin));
}

test("a new chain starts on the catenary with the hooks pinned", () => {
  const chain = buildChain(pins, 0.4);
  const [a, b] = hooksOf(pins);
  const first = chain.particles[0];
  const last = chain.particles.at(-1);
  assert.equal(first.pin, 0);
  assert.equal(last.pin, 1);
  assert.ok(Math.hypot(first.x - a.x, first.y - a.y, first.z - a.z) < 1e-9);
  assert.ok(Math.hypot(last.x - b.x, last.y - b.y, last.z - b.z) < 1e-9);
  const samples = sampleSpan(a, b, cableLength(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), 0.4), chain.spans[0].segs);
  assert.ok(sagOf(chain.particles) > 0.05);
  assert.ok(Math.abs(sagOf(chain.particles) - sagOf(samples)) < 1e-6);
});

test("pins stay fixed and a rested chain stays near the catenary", () => {
  const chain = buildChain(pins, 0.45);
  const hooks = hooksOf(pins);
  const before = sagOf(chain.particles);
  for (let i = 0; i < 180; i += 1) {
    stepRope(chain.particles, hooks, chain.rest, { iterations: 24, damping: 0.99 });
  }
  const first = chain.particles[0];
  const last = chain.particles.at(-1);
  assert.ok(Math.hypot(first.x - hooks[0].x, first.y - hooks[0].y, first.z - hooks[0].z) < 1e-6);
  assert.ok(Math.hypot(last.x - hooks[1].x, last.y - hooks[1].y, last.z - hooks[1].z) < 1e-6);
  assert.ok(Math.abs(sagOf(chain.particles) - before) < 0.06);
  assert.ok(meanTargetError(chain) < 0.06);
});

test("a tugged cable swings back toward the catenary", () => {
  const chain = buildChain(pins, 0.5);
  const hooks = hooksOf(pins);
  const mid = chain.particles[Math.floor(chain.particles.length / 2)];
  const restZ = mid.z;
  mid.z += 0.45;
  mid.pz = mid.z;
  mid.py = mid.y;
  mid.px = mid.x;
  let returned = false;
  for (let i = 0; i < 240; i += 1) {
    stepRope(chain.particles, hooks, chain.rest, { iterations: 24, damping: 0.992 });
    if (Math.abs(mid.z - restZ) < 0.12) returned = true;
  }
  assert.ok(returned);
  assert.ok(Math.abs(mid.z - restZ) < 0.18);
});

test("raising tension shortens the resting cable without rebuilding the chain", () => {
  const chain = buildChain(pins, 0.2);
  const before = chain.rest.reduce((sum, length) => sum + length, 0);
  const count = chain.particles.length;
  assert.equal(refreshChain(chain, pins, 0.95), true);
  const after = chain.rest.reduce((sum, length) => sum + length, 0);
  assert.ok(after < before);
  assert.equal(chain.particles.length, count);
  assert.ok(sagOf(chain.targets) < sagOf(buildChain(pins, 0.2).targets));
});

test("a tug is allowed to swing, then the strand is sent back to the catenary", () => {
  assert.equal(shouldSettle(200, 1), false);
  assert.equal(shouldSettle(800, 1e-5), true);
  assert.equal(shouldSettle(800, 1), false);
  assert.equal(shouldSettle(2100, 1), true);
});

test("a cable point inside the wall is pushed out in front of the facade", () => {
  const point = { x: 0.2, y: 1.4, z: -0.1, px: 0.2, py: 1.4, pz: -0.12 };
  resolveOutside(point);
  assert.ok(point.z > 0);
});
