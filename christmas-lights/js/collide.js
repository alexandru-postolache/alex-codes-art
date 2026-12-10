import { layout } from "./layout.js";

const PUSH = 0.012;
const { wall } = layout;
const y0 = wall.centerY - wall.height / 2;
const y1 = wall.centerY + wall.height / 2;

export const boxes = [
  {
    minX: -wall.width / 2,
    minY: y0,
    minZ: -wall.depth,
    maxX: wall.width / 2,
    maxY: y1,
    maxZ: 0,
  },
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

export function resolveOutside(p) {
  const x0 = p.x;
  const y0 = p.y;
  const z0 = p.z;
  for (let guard = 0; guard < 4; guard += 1) {
    let hit = false;
    for (const solid of boxes) hit = pushBox(p, solid) || hit;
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
