// Shared measurements for the meshes and the cable collision.
// The facade faces +Z. The front of the wall is z = 0.

export const layout = {
  wall: { width: 6.2, height: 3.4, depth: 0.38 },
  plinth: { width: 6.5, height: 0.1, depth: 0.56, front: 0.1 },
  roof: {
    width: 7.5,
    // Profile in [z, y], walking the outside of the eave and roof.
    profile: [
      [0.72, 3.18],
      [0.72, 3.56],
      [-0.22, 4.64],
      [-1.1, 3.5],
      [-1.1, 3.4],
      [0.62, 3.4],
      [0.62, 3.18],
    ],
  },
  window: { cx: 1.05, cy: 1.84, w: 1.5, h: 1.62, frame: 0.09, depth: 0.07, sill: 0.18 },
  door: { cx: -1.85, w: 0.96, h: 2.12, depth: 0.075 },
};

export function roofTopY(z) {
  if (z >= -0.22) {
    const t = (0.72 - z) / (0.72 + 0.22);
    return 3.56 + t * (4.64 - 3.56);
  }
  const t = (-0.22 - z) / (-0.22 + 1.1);
  return 4.64 + t * (3.5 - 4.64);
}
