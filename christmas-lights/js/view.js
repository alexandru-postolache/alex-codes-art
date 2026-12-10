import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { bulbBrightness, bulbHex } from "./palette.js";
import { bulbFractions, pointAtFraction } from "./catenary.js";
import { hookPosition } from "./rope.js";
import { buildHouse } from "./house.js";

const WIRE = new THREE.Color("#173222");
const WIRE_ACTIVE = new THREE.Color("#3e8f58");
const BRASS = new THREE.Color("#b8956a");
const BRASS_ACTIVE = new THREE.Color("#f0d7a2");
const MAX_BULBS = 800;
const RADIAL = 6;

function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const grd = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.35, "rgba(255,255,255,0.55)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function orthogonal(tangent) {
  const hint = Math.abs(tangent.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  return new THREE.Vector3().crossVectors(tangent, hint).normalize();
}

function makeCable(count) {
  const positions = new Float32Array(count * RADIAL * 3);
  const normals = new Float32Array(count * RADIAL * 3);
  const indices = [];
  for (let i = 0; i < count - 1; i += 1) {
    for (let j = 0; j < RADIAL; j += 1) {
      const a = i * RADIAL + j;
      const b = i * RADIAL + ((j + 1) % RADIAL);
      const c = (i + 1) * RADIAL + j;
      const d = (i + 1) * RADIAL + ((j + 1) % RADIAL);
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: WIRE, roughness: 0.62, metalness: 0.04 }),
  );
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.userData.count = count;
  return mesh;
}

function writeCable(geo, points) {
  const pos = geo.attributes.position.array;
  const nrm = geo.attributes.normal.array;
  const radius = 0.011;
  const tangents = points.map((point, index) => {
    const prev = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const t = new THREE.Vector3(next.x - prev.x, next.y - prev.y, next.z - prev.z);
    if (t.lengthSq() < 1e-10) t.set(0, -1, 0);
    return t.normalize();
  });
  let normal = orthogonal(tangents[0]);
  const bin = new THREE.Vector3();
  for (let i = 0; i < points.length; i += 1) {
    const tangent = tangents[i];
    normal.addScaledVector(tangent, -normal.dot(tangent));
    if (normal.lengthSq() < 1e-8) normal = orthogonal(tangent);
    else normal.normalize();
    bin.crossVectors(tangent, normal).normalize();
    for (let j = 0; j < RADIAL; j += 1) {
      const angle = (j / RADIAL) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const ox = normal.x * cos + bin.x * sin;
      const oy = normal.y * cos + bin.y * sin;
      const oz = normal.z * cos + bin.z * sin;
      const k = (i * RADIAL + j) * 3;
      pos[k] = points[i].x + ox * radius;
      pos[k + 1] = points[i].y + oy * radius;
      pos[k + 2] = points[i].z + oz * radius;
      nrm[k] = ox;
      nrm[k + 1] = oy;
      nrm[k + 2] = oz;
    }
  }
  geo.attributes.position.needsUpdate = true;
  geo.attributes.normal.needsUpdate = true;
  geo.computeBoundingSphere();
}

export function createView(viewport) {
  const canvas = document.createElement("canvas");
  viewport.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#070b16");

  const camera = new THREE.PerspectiveCamera(40, 1, 0.08, 120);
  camera.position.set(4.8, 4.35, 8.6);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0.05, 1.7, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 4.2;
  controls.maxDistance = 18;
  controls.minPolarAngle = 0.42;
  controls.maxPolarAngle = 1.46;
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.PAN,
  };
  controls.update();

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.4, 0.72);
  composer.addPass(bloom);

  const house = buildHouse(scene);
  const cables = new Map();

  const bulbGeo = new THREE.SphereGeometry(0.046, 18, 14);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, MAX_BULBS);
  bulbs.count = 0;
  bulbs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BULBS * 3), 3);
  bulbs.frustumCulled = false;
  scene.add(bulbs);

  const socketGeo = new THREE.SphereGeometry(0.016, 8, 6);
  const sockets = new THREE.InstancedMesh(
    socketGeo,
    new THREE.MeshStandardMaterial({ color: 0x241c18, roughness: 0.55 }),
    MAX_BULBS,
  );
  sockets.count = 0;
  sockets.frustumCulled = false;
  scene.add(sockets);

  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_BULBS * 3), 3));
  glowGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(MAX_BULBS * 3), 3));
  const glows = new THREE.Points(
    glowGeo,
    new THREE.PointsMaterial({
      map: glowTexture(),
      size: 0.55,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      vertexColors: true,
      opacity: 0.9,
    }),
  );
  glows.frustumCulled = false;
  scene.add(glows);

  const hookGeo = new THREE.SphereGeometry(0.042, 14, 12);
  const hooks = new THREE.InstancedMesh(
    hookGeo,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.72 }),
    400,
  );
  hooks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(400 * 3), 3);
  hooks.count = 0;
  hooks.frustumCulled = false;
  scene.add(hooks);

  const ghost = new THREE.Mesh(
    new THREE.SphereGeometry(0.03, 12, 10),
    new THREE.MeshStandardMaterial({
      color: BRASS_ACTIVE,
      transparent: true,
      opacity: 0.55,
      roughness: 0.4,
      metalness: 0.6,
    }),
  );
  ghost.visible = false;
  scene.add(ghost);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const raycaster = new THREE.Raycaster();

  function resize() {
    const rect = viewport.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    composer.setSize(width, height);
    bloom.setSize(width, height);
    canvas.style.width = "100%";
    canvas.style.height = "100%";
  }

  function syncCables(strands, activeId) {
    const seen = new Set();
    for (const strand of strands) {
      seen.add(strand.id);
      const points = strand.chain.particles;
      let mesh = cables.get(strand.id);
      if (points.length < 2) {
        if (mesh) mesh.visible = false;
        continue;
      }
      if (!mesh || mesh.userData.count !== points.length) {
        if (mesh) {
          scene.remove(mesh);
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
        mesh = makeCable(points.length);
        scene.add(mesh);
        cables.set(strand.id, mesh);
      }
      mesh.visible = true;
      mesh.material.color.copy(strand.id === activeId ? WIRE_ACTIVE : WIRE);
      writeCable(mesh.geometry, points);
    }
    for (const [id, mesh] of cables) {
      if (seen.has(id)) continue;
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
      cables.delete(id);
    }
  }

  function syncBulbs(strands, time) {
    let n = 0;
    const positions = glows.geometry.attributes.position.array;
    const colors = glows.geometry.attributes.color.array;
    for (const strand of strands) {
      const points = strand.chain.targets.length > 1 ? strand.chain.targets : strand.chain.particles;
      const live = strand.chain.particles;
      const fractions = strand.chain.particles.length > 1 ? bulbFractions(points, strand.spacing) : [];
      for (let i = 0; i < fractions.length && n < MAX_BULBS; i += 1) {
        const at = pointAtFraction(live, fractions[i]);
        if (!at) continue;
        const bright = bulbBrightness(i, time, strand.twinkle);
        color.set(bulbHex(strand, i));
        dummy.position.set(at.x, at.y - 0.072, at.z);
        dummy.scale.setScalar(0.92 + bright * 0.08);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        bulbs.setMatrixAt(n, dummy.matrix);
        bulbs.setColorAt(n, color);
        dummy.position.set(at.x, at.y - 0.012, at.z);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        sockets.setMatrixAt(n, dummy.matrix);
        const k = n * 3;
        positions[k] = at.x;
        positions[k + 1] = at.y - 0.064;
        positions[k + 2] = at.z;
        colors[k] = color.r * bright;
        colors[k + 1] = color.g * bright;
        colors[k + 2] = color.b * bright;
        n += 1;
      }
    }
    bulbs.count = n;
    sockets.count = n;
    bulbs.instanceMatrix.needsUpdate = true;
    if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
    sockets.instanceMatrix.needsUpdate = true;
    glows.geometry.setDrawRange(0, n);
    glows.geometry.attributes.position.needsUpdate = true;
    glows.geometry.attributes.color.needsUpdate = true;
    glows.geometry.computeBoundingSphere();
  }

  function syncHooks(strands, activeId) {
    let n = 0;
    for (const strand of strands) {
      for (const pin of strand.pins) {
        if (n >= 400) break;
        const at = hookPosition(pin);
        dummy.position.set(at.x, at.y, at.z);
        dummy.scale.setScalar(strand.id === activeId ? 1.15 : 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        hooks.setMatrixAt(n, dummy.matrix);
        hooks.setColorAt(n, strand.id === activeId ? BRASS_ACTIVE : BRASS);
        n += 1;
      }
    }
    hooks.count = n;
    hooks.instanceMatrix.needsUpdate = true;
    hooks.instanceColor.needsUpdate = true;
  }

  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(viewport);

  return {
    canvas,
    camera,
    controls,
    raycaster,
    pickables: house.pickables,
    resize,
    render(strands, activeId, time, dt, ghostPoint) {
      house.update(dt);
      syncCables(strands, activeId);
      syncBulbs(strands, time);
      syncHooks(strands, activeId);
      if (ghostPoint) {
        ghost.visible = true;
        ghost.position.set(ghostPoint.x, ghostPoint.y, ghostPoint.z);
      } else {
        ghost.visible = false;
      }
      controls.update();
      composer.render();
    },
  };
}
