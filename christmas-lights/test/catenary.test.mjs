import assert from "node:assert/strict";
import test from "node:test";
import {
  bulbFractions,
  cableLength,
  pointAtFraction,
  polylineLength,
  sagOf,
  sampleSpan,
} from "../js/catenary.js";

function chordY(points, index) {
  const t = index / (points.length - 1);
  return points[0].y + (points[points.length - 1].y - points[0].y) * t;
}

test("cable length shrinks as tension rises and stays longer than the span", () => {
  const loose = cableLength(2, 0);
  const mid = cableLength(2, 0.5);
  const tight = cableLength(2, 1);
  assert.ok(loose > mid && mid > tight);
  assert.ok(tight > 2);
  assert.ok(tight < 2 * 1.02);
  assert.ok(loose > 2 * 1.4);
});

test("a level catenary hangs below its chord and meets both hooks", () => {
  const a = { x: -1, y: 2, z: 0.2 };
  const b = { x: 1.4, y: 2, z: -0.3 };
  const points = sampleSpan(a, b, cableLength(Math.hypot(2.4, 0.5), 0.35), 32);
  assert.deepEqual(points[0], a);
  assert.deepEqual(points.at(-1), b);
  const mid = points[16];
  assert.ok(mid.y < 2 - 0.05);
  assert.ok(Math.abs(mid.x - (a.x + b.x) / 2) < 0.08);
  for (let i = 0; i < points.length; i += 1) {
    assert.ok(points[i].y <= chordY(points, i) + 1e-3);
  }
  const sag = sagOf(points);
  assert.ok(sag > 0.05);
});

test("more slack hangs lower, and a tight cable stays near the chord", () => {
  const a = { x: 0, y: 1, z: 0 };
  const b = { x: 2, y: 1, z: 0 };
  const span = 2;
  const loose = sampleSpan(a, b, cableLength(span, 0), 40);
  const tight = sampleSpan(a, b, cableLength(span, 1), 40);
  assert.ok(sagOf(loose) > sagOf(tight) + 0.4);
  assert.ok(sagOf(tight) < 0.08);
  assert.ok(Math.abs(polylineLength(loose) - cableLength(span, 0)) / cableLength(span, 0) < 0.02);
});

test("hooks at different heights stay on the curve and below the chord", () => {
  const a = { x: 0, y: 1.2, z: 0 };
  const b = { x: 1.6, y: 2.4, z: 0.4 };
  const straight = Math.hypot(1.6, 1.2, 0.4);
  const points = sampleSpan(a, b, straight * 1.25, 28);
  assert.ok(Math.hypot(points[0].x - a.x, points[0].y - a.y, points[0].z - a.z) < 1e-9);
  assert.ok(Math.hypot(points.at(-1).x - b.x, points.at(-1).y - b.y, points.at(-1).z - b.z) < 1e-9);
  for (let i = 1; i < points.length - 1; i += 1) {
    assert.ok(points[i].y <= chordY(points, i) + 1e-3);
  }
  assert.ok(sagOf(points) > 0.05);
});

test("a vertical pair bows outward instead of collapsing", () => {
  const a = { x: 0, y: 2.2, z: 0 };
  const b = { x: 0, y: 0.4, z: 0 };
  const points = sampleSpan(a, b, 2.6, 16, { x: 0, y: 0, z: 1 });
  assert.ok(Math.abs(points[0].y - 2.2) < 1e-9);
  assert.ok(Math.abs(points.at(-1).y - 0.4) < 1e-9);
  const bow = Math.max(...points.map((p) => p.z));
  assert.ok(bow > 0.15);
  assert.ok(points.every((p) => Number.isFinite(p.x + p.y + p.z)));
});

test("bulb fractions stay off the hooks and follow the cable", () => {
  const points = [
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
  ];
  const fractions = bulbFractions(points, 0.2);
  assert.deepEqual(fractions.map((f) => Number(f.toFixed(2))), [0.1, 0.3, 0.5, 0.7, 0.9]);
  const mid = pointAtFraction(points, 0.5);
  assert.ok(Math.abs(mid.x - 0.5) < 1e-9);
});
