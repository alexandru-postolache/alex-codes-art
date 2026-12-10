import { layout, roofTopY } from "./layout.js";

const PUSH = 0.012;

function box(minX, minY, minZ, maxX, maxY, maxZ) {
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

const { wall, plinth, window: win, door } = layout;

export const boxes = [
  box(-wall.width / 2, 0, -wall.depth, wall.width / 2, wall.height, 0),
  box(
    -plinth.width / 2,
    0,
    -wall.depth - 0.08,
    plinth.width / 2,
    plinth.height,
    plinth.front,
  ),
  box(-layout.roof.width / 2, 3.08, 0.72, layout.roof.width / 2, 3.56, 0.84),
  box(
    win.cx - win.w / 2 - 0.08,
    win.cy - win.h / 2 - 0.08,
    0,
    win.cx + win.w / 2 + 0.08,
    win.cy - win.h / 2 + 0.06,
    win.sill,
  ),
  box(door.cx - door.w / 2, plinth.height, 0, door.cx + door.w / 2, plinth.height + door.h, door.depth),
];

function insideBox(p, b) {
  return p.x > b.minX && p.x < b.maxX && p.y > b.minY && p.y < b.maxY && p.z > b.minZ && p.z < b.maxZ;
}

function pushBox(p, b) {
  if (!insideBox(p, b)) return false;
  const options = [
    { pen: p.x - b.minX, apply: () => { p.x = b.minX - PUSH; } },
    { pen: b.maxX - p.x, apply: () => { p.x = b.maxX + PUSH; } },
    { pen: p.y - b.minY, apply: () => { p.y = b.minY - PUSH; } },
    { pen: b.maxY - p.y, apply: () => { p.y = b.maxY + PUSH; } },
    { pen: p.z - b.minZ, apply: () => { p.z = b.minZ - PUSH; } },
    { pen: b.maxZ - p.z, apply: () => { p.z = b.maxZ + PUSH; } },
  ];
  let best = options[0];
  for (const option of options) if (option.pen < best.pen) best = option;
  best.apply();
  return true;
}

function pushRoof(p) {
  const half = layout.roof.width / 2;
  if (p.x < -half || p.x > half) return false;
  if (p.z < -1.12 || p.z > 0.74) return false;
  if (p.y < 3.4) return false;
  const top = roofTopY(p.z);
  if (p.y >= top) return false;

  const options = [
    { pen: p.y - 3.4, apply: () => { p.y = 3.4 - PUSH; } },
    { pen: top - p.y, apply: () => { p.y = top + PUSH; } },
    { pen: p.z - (-1.12), apply: () => { p.z = -1.12 - PUSH; } },
    { pen: 0.74 - p.z, apply: () => { p.z = 0.74 + PUSH; } },
    { pen: p.x - (-half), apply: () => { p.x = -half - PUSH; } },
    { pen: half - p.x, apply: () => { p.x = half + PUSH; } },
  ];
  let best = options[0];
  for (const option of options) if (option.pen < best.pen) best = option;
  best.apply();
  return true;
}

export function resolveOutside(p) {
  const x0 = p.x;
  const y0 = p.y;
  const z0 = p.z;
  for (let guard = 0; guard < 4; guard += 1) {
    let hit = false;
    for (const solid of boxes) hit = pushBox(p, solid) || hit;
    hit = pushRoof(p) || hit;
    if (!hit) break;
  }
  const dx = p.x - x0;
  const dy = p.y - y0;
  const dz = p.z - z0;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-8) return;
  const nx = dx / len;
  const ny = dy / len;
  const nz = dz / len;
  const vx = p.x - p.px;
  const vy = p.y - p.py;
  const vz = p.z - p.pz;
  const into = vx * nx + vy * ny + vz * nz;
  if (into < 0) {
    p.px = p.x - (vx - into * nx);
    p.py = p.y - (vy - into * ny);
    p.pz = p.z - (vz - into * nz);
  } else {
    p.px += dx;
    p.py += dy;
    p.pz += dz;
  }
}
