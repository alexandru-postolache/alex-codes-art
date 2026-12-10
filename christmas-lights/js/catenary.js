// A hanging cable between two hooks is a catenary:
// y = a * cosh((x - x0) / a) + C
// `a` grows with tension, so the curve flattens toward a straight line.
// Length L, horizontal span h, and vertical rise v determine `a`:
// sqrt(L^2 - v^2) = 2 a sinh(h / (2 a))

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function distance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

// Tension runs from 0 (deep droop) to 1 (almost straight).
// The extra length is what gives the cable its sag.
export function cableLength(span, tension) {
  const t = clamp(tension, 0, 1);
  const extra = 0.0015 + (1 - t) ** 1.55 * 0.68;
  return span * (1 + extra);
}

export function tensionName(tension) {
  if (tension > 0.85) return "Tight";
  if (tension > 0.6) return "Even swag";
  if (tension > 0.35) return "Loose";
  return "Deep droop";
}

function solveA(h, target) {
  const excess = target - h;
  if (!(excess > 1e-8) || !(h > 1e-8)) return Infinity;
  let a = h * Math.sqrt(h / (24 * excess));
  if (!Number.isFinite(a) || a < 1e-4) a = h;
  for (let i = 0; i < 32; i += 1) {
    const u = h / (2 * a);
    if (u > 18) return a;
    const su = Math.sinh(u);
    const cu = Math.cosh(u);
    const f = 2 * a * su - target;
    const fp = 2 * su - 2 * u * cu;
    if (Math.abs(fp) < 1e-14) break;
    let step = f / fp;
    const limit = a * 0.75;
    if (Math.abs(step) > limit) step = Math.sign(step) * limit;
    a -= step;
    if (a < 1e-4) a = 1e-4;
    if (Math.abs(step) < 1e-8 * (1 + a)) break;
  }
  return a;
}

function sampleStraight(a, b, segments) {
  const points = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    points.push({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
    });
  }
  return points;
}

// Used when two hooks are stacked and there is no horizontal span
// for a vertical-plane catenary to sit in. The spare length bows
// out along the wall normal and a little downward.
function sampleBow(a, b, length, segments, hint) {
  const hx = hint?.x ?? 0;
  const hz = hint?.z ?? 1;
  const flat = Math.hypot(hx, hz) || 1;
  let dx = hx / flat;
  let dy = -0.45;
  let dz = hz / flat;
  const scale = Math.hypot(dx, dy, dz) || 1;
  dx /= scale;
  dy /= scale;
  dz /= scale;

  const arc = (depth) => {
    let total = 0;
    let prev = null;
    const n = 36;
    for (let i = 0; i <= n; i += 1) {
      const t = i / n;
      const s = Math.sin(Math.PI * t) * depth;
      const p = {
        x: a.x + (b.x - a.x) * t + dx * s,
        y: a.y + (b.y - a.y) * t + dy * s,
        z: a.z + (b.z - a.z) * t + dz * s,
      };
      if (prev) total += distance(prev, p);
      prev = p;
    }
    return total;
  };

  const straight = distance(a, b);
  const goal = Math.max(length, straight);
  let lo = 0;
  let hi = Math.max(0.05, goal - straight);
  while (arc(hi) < goal && hi < 40) hi *= 2;
  for (let i = 0; i < 20; i += 1) {
    const mid = (lo + hi) / 2;
    if (arc(mid) < goal) lo = mid;
    else hi = mid;
  }
  const depth = (lo + hi) / 2;
  const points = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const s = Math.sin(Math.PI * t) * depth;
    points.push({
      x: a.x + (b.x - a.x) * t + dx * s,
      y: a.y + (b.y - a.y) * t + dy * s,
      z: a.z + (b.z - a.z) * t + dz * s,
    });
  }
  return points;
}

export function sampleSpan(a, b, length, segments, hint) {
  const count = Math.max(1, segments | 0);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const h = Math.hypot(dx, dz);
  const straight = Math.hypot(h, dy);
  const L = Math.max(length, straight);
  if (straight < 1e-6) return sampleStraight(a, b, count);
  if (h < 0.04) return sampleBow(a, b, L, count, hint);

  const target = Math.sqrt(Math.max(L * L - dy * dy, 0));
  const param = solveA(h, target);
  if (!Number.isFinite(param) || param > 1e6) return sampleStraight(a, b, count);

  const ratio = (L + dy) / (L - dy);
  if (!(ratio > 0) || !Number.isFinite(ratio)) return sampleStraight(a, b, count);
  const x0 = (h - param * Math.log(ratio)) / 2;
  const dirX = dx / h;
  const dirZ = dz / h;
  const points = [];
  for (let i = 0; i <= count; i += 1) {
    const x = (h * i) / count;
    const y = param * (Math.cosh((x - x0) / param) - Math.cosh(x0 / param));
    points.push({
      x: a.x + dirX * x,
      y: a.y + y,
      z: a.z + dirZ * x,
    });
  }
  points[0] = { x: a.x, y: a.y, z: a.z };
  points[count] = { x: b.x, y: b.y, z: b.z };
  return points;
}

export function polylineLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += distance(points[i - 1], points[i]);
  return total;
}

// How far the cable hangs below the straight line between its ends.
export function sagOf(points) {
  if (points.length < 2) return 0;
  const a = points[0];
  const b = points[points.length - 1];
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const ab2 = abx * abx + aby * aby + abz * abz;
  let max = 0;
  for (const point of points) {
    let t = 0;
    if (ab2 > 1e-12) {
      t = ((point.x - a.x) * abx + (point.y - a.y) * aby + (point.z - a.z) * abz) / ab2;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    max = Math.max(max, a.y + aby * t - point.y);
  }
  return max;
}

export function pointAtFraction(points, fraction) {
  const total = polylineLength(points);
  if (total < 1e-8 || points.length === 0) return null;
  let remaining = clamp(fraction, 0, 1) * total;
  for (let i = 1; i < points.length; i += 1) {
    const seg = distance(points[i - 1], points[i]);
    if (remaining <= seg || i === points.length - 1) {
      const t = seg < 1e-8 ? 0 : remaining / seg;
      const a = points[i - 1];
      const b = points[i];
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
      };
    }
    remaining -= seg;
  }
  return { ...points[points.length - 1] };
}

// Bulb positions as fractions of the resting cable, so a tug
// slides the same bulbs along the swung curve instead of spawning new ones.
export function bulbFractions(points, spacing) {
  const total = polylineLength(points);
  const gap = Math.max(spacing, 0.05);
  const fractions = [];
  if (total < gap * 0.5) return fractions;
  for (let d = gap * 0.5; d < total - gap * 0.2 && fractions.length < 800; d += gap) {
    fractions.push(d / total);
  }
  return fractions;
}

export function formatLength(meters) {
  if (!Number.isFinite(meters)) return "—";
  const cm = Math.round(meters * 100);
  if (cm < 100) return `${cm} cm`;
  return `${(meters).toFixed(2)} m`;
}
