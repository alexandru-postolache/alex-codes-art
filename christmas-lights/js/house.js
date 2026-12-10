import * as THREE from "three";
import { layout } from "./layout.js";

const TRIM = 0xefe2cf;
const WALL = 0x3a4154;
const ROOF = 0x7d8b9e;
const SOFFIT = 0xd9cbb8;
const DOOR = 0x8c2c36;
const STONE = 0x2a2e38;

function standard(color, extras = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.86,
    metalness: 0.02,
    ...extras,
  });
}

function add(group, mesh, { pick, name, shadow = true } = {}) {
  if (shadow) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  if (pick) {
    mesh.userData.pick = true;
    mesh.userData.surface = name;
  }
  group.add(mesh);
  return mesh;
}

function box(w, h, d, material) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
}

function roofGeometry() {
  const shape = new THREE.Shape();
  const [first, ...rest] = layout.roof.profile;
  shape.moveTo(first[0], first[1]);
  for (const [z, y] of rest) shape.lineTo(z, y);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: layout.roof.width,
    bevelEnabled: false,
  });
  // Shape x becomes world z. Extrusion becomes world x, centered.
  geo.rotateY(-Math.PI / 2);
  geo.translate(layout.roof.width / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

function tree(group, x, scale) {
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16 * scale, 0.18 * scale, 0.16 * scale, 12),
    standard(0x6a442c, { roughness: 0.7 }),
  );
  pot.position.set(x, 0.08 * scale, 1.15);
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05 * scale, 0.07 * scale, 0.28 * scale, 8),
    standard(0x4a3024),
  );
  trunk.position.set(x, 0.26 * scale, 1.15);
  const foliageMat = standard(0x1d3a2a, { roughness: 0.95 });
  for (let i = 0; i < 3; i += 1) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry((0.46 - i * 0.08) * scale, 0.55 * scale, 8), foliageMat);
    cone.position.set(x, 0.55 * scale + i * 0.34 * scale, 1.15);
    cone.castShadow = true;
    group.add(cone);
  }
  pot.castShadow = trunk.castShadow = true;
  group.add(pot, trunk);
}

function snowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const grd = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,0.95)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildHouse(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const pickables = [];
  const { wall, plinth, window: win, door } = layout;

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(16, 48),
    standard(0xd5dee8, { roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const path = box(1.15, 0.02, 2.4, standard(0xb7c2cc, { roughness: 1 }));
  path.position.set(door.cx, 0.01, 1.15);
  path.receiveShadow = true;
  group.add(path);

  const plinthMesh = box(plinth.width, plinth.height, plinth.depth, standard(STONE, { roughness: 0.78 }));
  plinthMesh.position.set(0, plinth.height / 2, plinth.front - plinth.depth / 2);
  add(group, plinthMesh, { shadow: true });

  const wallMesh = box(wall.width, wall.height, wall.depth, standard(WALL));
  wallMesh.position.set(0, wall.height / 2, -wall.depth / 2);
  add(group, wallMesh, { pick: true, name: "Wall" });

  const frieze = box(wall.width + 0.08, 0.1, 0.08, standard(TRIM, { roughness: 0.55 }));
  frieze.position.set(0, wall.height - 0.05, 0.04);
  add(group, frieze, { pick: true, name: "Eaves" });

  for (const side of [-1, 1]) {
    const board = box(0.1, wall.height, 0.06, standard(TRIM, { roughness: 0.55 }));
    board.position.set(side * (wall.width / 2 - 0.05), wall.height / 2, 0.03);
    add(group, board, { pick: true, name: "Wall" });
  }

  const roof = new THREE.Mesh(
    roofGeometry(),
    standard(ROOF, { roughness: 0.88, side: THREE.DoubleSide }),
  );
  add(group, roof, { pick: true, name: "Roof" });

  const fascia = box(layout.roof.width, 0.48, 0.12, standard(TRIM, { roughness: 0.5 }));
  fascia.position.set(0, 3.32, 0.78);
  add(group, fascia, { pick: true, name: "Eaves" });

  const soffit = box(layout.roof.width - 0.04, 0.02, 0.6, standard(SOFFIT, { roughness: 0.8, side: THREE.DoubleSide }));
  soffit.position.set(0, 3.37, 0.32);
  add(group, soffit, { pick: true, name: "Eaves" });

  const recess = box(win.w - 0.02, win.h - 0.02, 0.04, standard(0x141820));
  recess.position.set(win.cx, win.cy, 0.02);
  group.add(recess);

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(win.w - win.frame * 2, win.h - win.frame * 2),
    new THREE.MeshBasicMaterial({ color: 0xffc48a }),
  );
  glass.position.set(win.cx, win.cy, 0.045);
  add(group, glass, { pick: true, name: "Window", shadow: false });

  const frameMat = standard(TRIM, { roughness: 0.5 });
  const frameZ = win.depth / 2;
  const outerW = win.w;
  const outerH = win.h;
  const top = box(outerW + 0.08, win.frame, win.depth, frameMat);
  top.position.set(win.cx, win.cy + outerH / 2, frameZ);
  const bottom = box(outerW + 0.08, win.frame, win.depth, frameMat);
  bottom.position.set(win.cx, win.cy - outerH / 2, frameZ);
  const left = box(win.frame, outerH, win.depth, frameMat);
  left.position.set(win.cx - outerW / 2, win.cy, frameZ);
  const right = box(win.frame, outerH, win.depth, frameMat);
  right.position.set(win.cx + outerW / 2, win.cy, frameZ);
  for (const piece of [top, bottom, left, right]) add(group, piece, { pick: true, name: "Window" });

  const muntinMat = standard(TRIM, { roughness: 0.45 });
  const muntinV = box(0.035, outerH - win.frame, 0.03, muntinMat);
  muntinV.position.set(win.cx, win.cy, 0.055);
  const muntinH = box(outerW - win.frame, 0.035, 0.03, muntinMat);
  muntinH.position.set(win.cx, win.cy, 0.055);
  add(group, muntinV, { pick: true, name: "Window" });
  add(group, muntinH, { pick: true, name: "Window" });

  const sill = box(outerW + 0.28, 0.07, win.sill, standard(TRIM, { roughness: 0.48 }));
  sill.position.set(win.cx, win.cy - outerH / 2 - 0.02, win.sill / 2 - 0.01);
  add(group, sill, { pick: true, name: "Window" });

  const curtainMat = new THREE.MeshBasicMaterial({ color: 0xc47a45 });
  for (const side of [-1, 1]) {
    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(0.18, outerH - win.frame * 2.2), curtainMat);
    curtain.position.set(win.cx + side * (outerW / 2 - win.frame - 0.12), win.cy - 0.02, 0.03);
    group.add(curtain);
  }

  const doorLeaf = box(door.w, door.h, door.depth, standard(DOOR, { roughness: 0.62 }));
  doorLeaf.position.set(door.cx, plinth.height + door.h / 2, door.depth / 2);
  add(group, doorLeaf, { pick: true, name: "Door" });

  const doorFrame = standard(TRIM, { roughness: 0.5 });
  const jambL = box(0.08, door.h + 0.08, 0.1, doorFrame);
  jambL.position.set(door.cx - door.w / 2 - 0.04, plinth.height + door.h / 2, 0.05);
  const jambR = box(0.08, door.h + 0.08, 0.1, doorFrame);
  jambR.position.set(door.cx + door.w / 2 + 0.04, plinth.height + door.h / 2, 0.05);
  const head = box(door.w + 0.16, 0.08, 0.1, doorFrame);
  head.position.set(door.cx, plinth.height + door.h + 0.04, 0.05);
  for (const piece of [jambL, jambR, head]) add(group, piece, { pick: true, name: "Door" });

  const doorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.28, 0.42),
    new THREE.MeshBasicMaterial({ color: 0xffd2a0 }),
  );
  doorGlass.position.set(door.cx, plinth.height + door.h - 0.48, door.depth + 0.01);
  add(group, doorGlass, { pick: true, name: "Door", shadow: false });

  const wreath = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.035, 8, 18),
    standard(0x234833, { roughness: 0.8 }),
  );
  wreath.position.set(door.cx, plinth.height + door.h * 0.62, door.depth + 0.02);
  wreath.castShadow = true;
  group.add(wreath);
  const bow = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), standard(0xc73a3a, { roughness: 0.45 }));
  bow.position.set(door.cx, plinth.height + door.h * 0.62 - 0.16, door.depth + 0.04);
  group.add(bow);

  tree(group, -4.15, 1.15);
  tree(group, 4.25, 0.85);

  const starPositions = [];
  for (let i = 0; i < 420; i += 1) {
    const radius = 36 + Math.random() * 28;
    const theta = Math.random() * Math.PI * 2;
    const y = 6 + Math.random() ** 0.65 * 32;
    const ring = Math.sqrt(Math.max(radius * radius - y * y, 4));
    starPositions.push(Math.cos(theta) * ring, y, Math.sin(theta) * ring);
  }
  const stars = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3)),
    new THREE.PointsMaterial({ color: 0xf7f1e4, size: 0.18, sizeAttenuation: true }),
  );
  scene.add(stars);

  const flakes = [];
  for (let i = 0; i < 180; i += 1) {
    flakes.push({
      x: (Math.random() - 0.5) * 16,
      y: Math.random() * 7,
      z: -1 + Math.random() * 8,
      s: 0.35 + Math.random() * 0.9,
    });
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(flakes.length * 3), 3));
  const snow = new THREE.Points(
    snowGeo,
    new THREE.PointsMaterial({
      map: snowTexture(),
      color: 0xffffff,
      size: 0.07,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: true,
      opacity: 0.8,
    }),
  );
  scene.add(snow);

  const hemi = new THREE.HemisphereLight(0x8ea4c8, 0x2a211c, 0.55);
  scene.add(hemi);

  const moon = new THREE.DirectionalLight(0xd7e4ff, 1.25);
  moon.position.set(12, 16, 9);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 48;
  moon.shadow.camera.left = -10;
  moon.shadow.camera.right = 10;
  moon.shadow.camera.top = 10;
  moon.shadow.camera.bottom = -10;
  moon.shadow.bias = -0.00035;
  moon.shadow.normalBias = 0.03;
  moon.target.position.set(0, 1.6, 0);
  scene.add(moon, moon.target);

  const moonDisc = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 28, 18),
    new THREE.MeshBasicMaterial({ color: 0xf4ecd8 }),
  );
  moonDisc.position.set(22, 16, 14);
  scene.add(moonDisc);

  const windowLight = new THREE.PointLight(0xffb15e, 4.5, 8, 2);
  windowLight.position.set(win.cx, win.cy, 0.55);
  scene.add(windowLight);
  const doorLight = new THREE.PointLight(0xffc48a, 2.4, 4.5, 2);
  doorLight.position.set(door.cx, 1.7, 0.7);
  scene.add(doorLight);

  group.traverse((obj) => {
    if (obj.userData.pick) pickables.push(obj);
  });

  return {
    pickables,
    update(dt) {
      const attr = snowGeo.attributes.position;
      for (let i = 0; i < flakes.length; i += 1) {
        const flake = flakes[i];
        flake.y -= dt * flake.s * 0.55;
        flake.x += Math.sin(flake.y * 2 + i) * dt * 0.05;
        if (flake.y < 0) {
          flake.y = 6.5 + Math.random();
          flake.x = (Math.random() - 0.5) * 16;
          flake.z = -1 + Math.random() * 8;
        }
        attr.setXYZ(i, flake.x, flake.y, flake.z);
      }
      attr.needsUpdate = true;
    },
  };
}
