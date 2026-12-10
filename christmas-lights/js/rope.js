import { cableLength, distance, sampleSpan } from "./catenary.js";

export const HOOK_OFFSET = 0.045;

export function hookPosition(pin) {
  return {
    x: pin.x + pin.nx * HOOK_OFFSET,
    y: pin.y + pin.ny * HOOK_OFFSET,
    z: pin.z + pin.nz * HOOK_OFFSET,
  };
}

export function segmentCount(span) {
  if (span < 1e-4) return 1;
  return Math.max(6, Math.min(36, Math.round(span / 0.13)));
}

function sagHint(a, b) {
  let x = (a?.nx || 0) + (b?.nx || 0);
  let z = (a?.nz || 0) + (b?.nz || 0);
  if (Math.hypot(x, z) < 1e-4) {
    x = 0;
    z = 1;
  }
  return { x, y: 0, z };
}

function particle(point, pin) {
  return {
    x: point.x,
    y: point.y,
    z: point.z,
    px: point.x,
    py: point.y,
    pz: point.z,
    pin,
    grab: false,
    gx: point.x,
    gy: point.y,
    gz: point.z,
  };
}

export function buildChain(pins, tension) {
  const particles = [];
  const rest = [];
  const targets = [];
  const spans = [];
  if (pins.length === 0) return { particles, rest, targets, spans };

  const first = hookPosition(pins[0]);
  particles.push(particle(first, 0));
  targets.push({ ...first });

  for (let i = 0; i < pins.length - 1; i += 1) {
    const a = hookPosition(pins[i]);
    const b = hookPosition(pins[i + 1]);
    const span = distance(a, b);
    const segs = segmentCount(span);
    const samples = sampleSpan(a, b, cableLength(span, tension), segs, sagHint(pins[i], pins[i + 1]));
    const start = particles.length - 1;
    for (let s = 1; s < samples.length; s += 1) {
      const prev = samples[s - 1];
      const next = samples[s];
      rest.push(distance(prev, next));
      const isEnd = s === samples.length - 1;
      particles.push(particle(next, isEnd ? i + 1 : -1));
      targets.push({ x: next.x, y: next.y, z: next.z });
    }
    spans.push({ start, end: particles.length - 1, pinA: i, pinB: i + 1, segs });
  }
  return { particles, rest, targets, spans };
}

// Keep the current swing, but aim it at the catenary for the new pins or tension.
// Returns false when a span needs a different number of particles.
export function refreshChain(chain, pins, tension) {
  if (!chain || pins.length < 2) return false;
  if (chain.spans.length !== pins.length - 1) return false;
  for (const span of chain.spans) {
    const a = hookPosition(pins[span.pinA]);
    const b = hookPosition(pins[span.pinB]);
    if (segmentCount(distance(a, b)) !== span.segs) return false;
  }

  for (const span of chain.spans) {
    const a = hookPosition(pins[span.pinA]);
    const b = hookPosition(pins[span.pinB]);
    const samples = sampleSpan(
      a,
      b,
      cableLength(distance(a, b), tension),
      span.segs,
      sagHint(pins[span.pinA], pins[span.pinB]),
    );
    for (let s = 0; s < span.segs; s += 1) {
      const prev = samples[s];
      const next = samples[s + 1];
      chain.rest[span.start + s] = distance(prev, next);
      chain.targets[span.start + s] = { x: prev.x, y: prev.y, z: prev.z };
    }
    chain.targets[span.end] = { ...samples[span.segs] };
  }

  for (const p of chain.particles) {
    if (p.pin < 0) continue;
    const hook = hookPosition(pins[p.pin]);
    p.x = hook.x;
    p.y = hook.y;
    p.z = hook.z;
  }
  return true;
}

export function snapChain(chain) {
  for (let i = 0; i < chain.particles.length; i += 1) {
    const t = chain.targets[i];
    const p = chain.particles[i];
    p.x = p.px = t.x;
    p.y = p.py = t.y;
    p.z = p.pz = t.z;
    p.grab = false;
  }
}

export function blendTowardTarget(chain, amount) {
  for (let i = 0; i < chain.particles.length; i += 1) {
    const p = chain.particles[i];
    if (p.pin >= 0 || p.grab) continue;
    const t = chain.targets[i];
    p.x += (t.x - p.x) * amount;
    p.y += (t.y - p.y) * amount;
    p.z += (t.z - p.z) * amount;
    p.px += (p.x - p.px) * 0.35;
    p.py += (p.y - p.py) * 0.35;
    p.pz += (p.z - p.pz) * 0.35;
  }
}

// Real time, not frame count: a slow machine still has to finish the swing
// and land back on the catenary instead of a stretched rest pose.
export function shouldSettle(elapsedMs, speed) {
  if (elapsedMs > 2000) return true;
  return elapsedMs > 500 && speed < 2e-4;
}

export function meanSquareSpeed(particles) {
  let energy = 0;
  let count = 0;
  for (const p of particles) {
    if (p.pin >= 0 || p.grab) continue;
    energy += (p.x - p.px) ** 2 + (p.y - p.py) ** 2 + (p.z - p.pz) ** 2;
    count += 1;
  }
  return count ? energy / count : 0;
}

export function meanTargetError(chain) {
  let error = 0;
  let count = 0;
  for (let i = 0; i < chain.particles.length; i += 1) {
    const p = chain.particles[i];
    if (p.pin >= 0) continue;
    const t = chain.targets[i];
    error += Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z);
    count += 1;
  }
  return count ? error / count : 0;
}

function satisfy(particles, pins, rest) {
  for (let i = 0; i < rest.length; i += 1) {
    const a = particles[i];
    const b = particles[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dy, dz) || 1e-8;
    const diff = (dist - rest[i]) / dist;
    const aFree = a.pin < 0 && !a.grab;
    const bFree = b.pin < 0 && !b.grab;
    const invA = aFree ? 1 : 0;
    const invB = bFree ? 1 : 0;
    const sum = invA + invB;
    if (sum === 0) continue;
    const ca = (invA / sum) * diff;
    const cb = (invB / sum) * diff;
    a.x += dx * ca;
    a.y += dy * ca;
    a.z += dz * ca;
    b.x -= dx * cb;
    b.y -= dy * cb;
    b.z -= dz * cb;
  }
  for (const p of particles) {
    if (p.pin >= 0) {
      const pin = pins[p.pin];
      p.x = pin.x;
      p.y = pin.y;
      p.z = pin.z;
    } else if (p.grab) {
      p.x = p.gx;
      p.y = p.gy;
      p.z = p.gz;
    }
  }
}

export function stepRope(particles, pins, rest, options = {}) {
  const dt = options.dt ?? 1 / 60;
  const gravity = options.gravity ?? 9.81;
  const iterations = options.iterations ?? 22;
  const damping = options.damping ?? 0.99;
  const collide = options.collide;
  const drop = gravity * dt * dt;

  for (const p of particles) {
    if (p.pin >= 0) {
      const pin = pins[p.pin];
      p.x = p.px = pin.x;
      p.y = p.py = pin.y;
      p.z = p.pz = pin.z;
      continue;
    }
    if (p.grab) {
      p.px = p.x;
      p.py = p.y;
      p.pz = p.z;
      p.x = p.gx;
      p.y = p.gy;
      p.z = p.gz;
      continue;
    }
    const vx = (p.x - p.px) * damping;
    const vy = (p.y - p.py) * damping;
    const vz = (p.z - p.pz) * damping;
    p.px = p.x;
    p.py = p.y;
    p.pz = p.z;
    p.x += vx;
    p.y += vy - drop;
    p.z += vz;
  }

  for (let k = 0; k < iterations; k += 1) satisfy(particles, pins, rest);
  if (!collide) return;

  for (const p of particles) {
    if (p.pin < 0 && !p.grab) collide(p);
  }
  for (let k = 0; k < 6; k += 1) satisfy(particles, pins, rest);
}
