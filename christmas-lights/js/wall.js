import * as THREE from "three";
import { layout } from "./layout.js";

const BRICK_W = 0.23;
const COURSE = 0.072;

function brickTextures() {
  const w = 512;
  const h = 512;
  const cols = 6;
  const rows = 12;
  const mortar = 8;
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = w;
  colorCanvas.height = h;
  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = w;
  roughCanvas.height = h;
  const colorCtx = colorCanvas.getContext("2d");
  const roughCtx = roughCanvas.getContext("2d");
  const height = new Float32Array(w * h);

  colorCtx.fillStyle = "#6a5348";
  colorCtx.fillRect(0, 0, w, h);
  roughCtx.fillStyle = "#f2f2f2";
  roughCtx.fillRect(0, 0, w, h);

  const cellW = w / cols;
  const cellH = h / rows;
  for (let row = 0; row < rows; row += 1) {
    const offset = row % 2 ? cellW / 2 : 0;
    for (let col = -1; col <= cols; col += 1) {
      const x0 = Math.round(col * cellW + offset + mortar / 2);
      const y0 = Math.round(row * cellH + mortar / 2);
      const bw = Math.round(cellW - mortar);
      const bh = Math.round(cellH - mortar);
      const tone = 0.72 + Math.random() * 0.34;
      const rust = Math.random();
      const r = Math.floor((118 + rust * 36) * tone);
      const g = Math.floor((48 + rust * 10) * tone);
      const b = Math.floor((38 + (1 - rust) * 8) * tone);
      colorCtx.fillStyle = `rgb(${r},${g},${b})`;
      colorCtx.fillRect(x0, y0, bw, bh);
      const rough = Math.floor(150 + Math.random() * 50);
      roughCtx.fillStyle = `rgb(${rough},${rough},${rough})`;
      roughCtx.fillRect(x0, y0, bw, bh);
      for (let n = 0; n < 22; n += 1) {
        const sx = x0 + 2 + Math.random() * (bw - 4);
        const sy = y0 + 2 + Math.random() * (bh - 4);
        const grit = Math.floor(Math.random() * 40 - 18);
        colorCtx.fillStyle = `rgba(${r + grit},${g + grit},${b + grit},0.55)`;
        colorCtx.fillRect(sx, sy, 1 + Math.random() * 2, 1);
      }
      for (let yy = 0; yy < bh; yy += 1) {
        for (let xx = 0; xx < bw; xx += 1) {
          const px = x0 + xx;
          const py = y0 + yy;
          if (px < 0 || py < 0 || px >= w || py >= h) continue;
          const edge = Math.min(xx, yy, bw - 1 - xx, bh - 1 - yy);
          const bevel = Math.min(1, edge / 4.5);
          const pit = Math.random() < 0.04 ? 0.15 : 0;
          height[py * w + px] = 0.2 + bevel * 0.8 - pit;
        }
      }
    }
  }

  const normal = document.createElement("canvas");
  normal.width = w;
  normal.height = h;
  const nctx = normal.getContext("2d");
  const image = nctx.createImageData(w, h);
  const strength = 1.5;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const sample = (sx, sy) => height[((sy + h) % h) * w + ((sx + w) % w)];
      const nx = (sample(x - 1, y) - sample(x + 1, y)) * strength;
      const ny = (sample(x, y - 1) - sample(x, y + 1)) * strength;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * w + x) * 4;
      image.data[i] = (nx / len) * 127 + 128;
      image.data[i + 1] = (ny / len) * 127 + 128;
      image.data[i + 2] = (nz / len) * 127 + 128;
      image.data[i + 3] = 255;
    }
  }
  nctx.putImageData(image, 0, 0);

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  const roughTex = new THREE.CanvasTexture(roughCanvas);
  const normalTex = new THREE.CanvasTexture(normal);
  for (const tex of [colorTex, roughTex, normalTex]) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.colorSpace = tex === colorTex ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.repeat.set(layout.wall.width / (cols * BRICK_W), layout.wall.height / (rows * COURSE));
  }
  return { colorTex, roughTex, normalTex };
}

export function buildWall(scene) {
  const { wall } = layout;
  const { colorTex, roughTex, normalTex } = brickTextures();
  const group = new THREE.Group();
  scene.add(group);

  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(wall.width, wall.height),
    new THREE.MeshStandardMaterial({
      map: colorTex,
      normalMap: normalTex,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughnessMap: roughTex,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.18,
    }),
  );
  face.position.set(0, wall.centerY, 0);
  face.receiveShadow = true;
  face.userData.pick = true;
  face.userData.surface = "Wall";
  group.add(face);

  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(wall.width, wall.height, wall.depth),
    new THREE.MeshStandardMaterial({ color: 0x5c3a34, roughness: 0.94, metalness: 0 }),
  );
  slab.position.set(0, wall.centerY, -wall.depth / 2 - 0.004);
  slab.castShadow = true;
  slab.receiveShadow = true;
  slab.userData.pick = true;
  slab.userData.surface = "Wall";
  group.add(slab);

  const hemi = new THREE.HemisphereLight(0x8ea0be, 0x2a211c, 0.38);
  scene.add(hemi);

  const moon = new THREE.DirectionalLight(0xd5e2f4, 0.85);
  moon.position.set(-6, 9, 7);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 28;
  moon.shadow.camera.left = -6;
  moon.shadow.camera.right = 6;
  moon.shadow.camera.top = 6;
  moon.shadow.camera.bottom = -4;
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.02;
  moon.target.position.set(0, wall.centerY, 0);
  scene.add(moon, moon.target);

  return {
    pickables: [face, slab],
    update() {},
  };
}
