import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { bulbBrightness, bulbHex } from "./palette.js";
import { bulbFractions, pointAtFraction } from "./catenary.js";
import { hookPosition } from "./rope.js";
import { buildWall } from "./wall.js";

const WIRE = new THREE.Color("#1a3324");
const WIRE_ACTIVE = new THREE.Color("#245338");
const ZINC = new THREE.Color("#8d8478");
const ZINC_ACTIVE = new THREE.Color("#c9bfae");
const MAX_BULBS = 800;
const LIGHTS = 14;
const RADIAL = 7;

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

function tintEmissive(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= diffuseColor.rgb;",
    );
  };
}

function bulbGeometry() {
  const geo = new THREE.SphereGeometry(0.017, 24, 18);
  geo.scale(1, 1.35, 1);
  geo.translate(0, -0.03, 0);
  return geo;
}

function socketGeometry() {
  const geo = new THREE.CylinderGeometry(0.0062, 0.0072, 0.012, 8);
  geo.translate(0, -0.006, 0);
  return geo;
}

function hookGeometry() {
  const nail = new THREE.CylinderGeometry(0.0032, 0.0032, 0.036, 6);
  nail.rotateX(Math.PI / 2);
  nail.translate(0, 0, -0.016);
  const eye = new THREE.TorusGeometry(0.011, 0.0028, 6, 12, Math.PI * 1.35);
  eye.rotateX(Math.PI / 2);
  eye.translate(0, -0.009, 0.002);
  return mergeGeometries([nail, eye]);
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
    new THREE.MeshStandardMaterial({ color: WIRE, roughness: 0.72, metalness: 0.02 }),
  );
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.userData.count = count;
  return mesh;
}

function writeCable(geo, points) {
  const pos = geo.attributes.position.array;
  const nrm = geo.attributes.normal.array;
  const radius = 0.0046;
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
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#070b16");

  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 80);
  camera.position.set(0.12, 3.05, 3.55);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 2.95, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 1.6;
  controls.maxDistance = 7.2;
  controls.minPolarAngle = 0.95;
  controls.maxPolarAngle = 1.62;
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.PAN,
  };
  controls.update();

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.1, 0.35, 0.94);
  composer.addPass(bloom);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const wall = buildWall(scene);
  const cables = new Map();

  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.16,
    metalness: 0.04,
    emissive: 0xffffff,
    emissiveIntensity: 0.55,
    envMapIntensity: 0.28,
  });
  tintEmissive(bulbMat);
  const bulbs = new THREE.InstancedMesh(bulbGeometry(), bulbMat, MAX_BULBS);
  bulbs.count = 0;
  bulbs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BULBS * 3), 3);
  bulbs.frustumCulled = false;
  scene.add(bulbs);

  const sockets = new THREE.InstancedMesh(
    socketGeometry(),
    new THREE.MeshStandardMaterial({ color: 0x6e655c, roughness: 0.42, metalness: 0.78, envMapIntensity: 0.6 }),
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
      size: 0.08,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      vertexColors: true,
      opacity: 0.2,
    }),
  );
  glows.frustumCulled = false;
  scene.add(glows);

  const hookGeo = hookGeometry();
  const hooks = new THREE.InstancedMesh(
    hookGeo,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0.86, envMapIntensity: 0.55 }),
    400,
  );
  hooks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(400 * 3), 3);
  hooks.count = 0;
  hooks.frustumCulled = false;
  scene.add(hooks);

  const ghost = new THREE.Mesh(
    hookGeo,
    new THREE.MeshStandardMaterial({
      color: ZINC_ACTIVE,
      transparent: true,
      opacity: 0.45,
      roughness: 0.34,
      metalness: 0.8,
    }),
  );
  ghost.visible = false;
  scene.add(ghost);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const outward = new THREE.Vector3(0, 0, 1);
  const aim = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const bulbLights = [];
  for (let i = 0; i < LIGHTS; i += 1) {
    const light = new THREE.PointLight(0xfff1d6, 0, 2.4, 2);
    light.visible = false;
    scene.add(light);
    bulbLights.push(light);
  }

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
        dummy.position.set(at.x, at.y, at.z);
        dummy.quaternion.identity();
        dummy.scale.setScalar(0.98 + bright * 0.04);
        dummy.updateMatrix();
        bulbs.setMatrixAt(n, dummy.matrix);
        bulbs.setColorAt(n, color.clone().multiplyScalar(0.35 + 0.65 * bright));
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        sockets.setMatrixAt(n, dummy.matrix);
        const k = n * 3;
        positions[k] = at.x;
        positions[k + 1] = at.y - 0.03;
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
    for (let i = 0; i < LIGHTS; i += 1) {
      const light = bulbLights[i];
      if (n === 0) {
        light.visible = false;
        continue;
      }
      const index = Math.min(n - 1, Math.floor(((i + 0.5) * n) / LIGHTS));
      const k = index * 3;
      light.visible = true;
      light.position.set(positions[k], positions[k + 1], positions[k + 2] + 0.12);
      light.color.setRGB(colors[k], colors[k + 1], colors[k + 2]);
      light.intensity = 0.28;
    }
  }

  function syncHooks(strands, activeId) {
    let n = 0;
    for (const strand of strands) {
      for (const pin of strand.pins) {
        if (n >= 400) break;
        const at = hookPosition(pin);
        dummy.position.set(at.x, at.y, at.z);
        dummy.scale.setScalar(1);
        dummy.quaternion.setFromUnitVectors(outward, aim.set(pin.nx, pin.ny, pin.nz).normalize());
        dummy.updateMatrix();
        hooks.setMatrixAt(n, dummy.matrix);
        hooks.setColorAt(n, strand.id === activeId ? ZINC_ACTIVE : ZINC);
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
    pickables: wall.pickables,
    resize,
    render(strands, activeId, time, dt, ghostPoint) {
      wall.update(dt);
      syncCables(strands, activeId);
      syncBulbs(strands, time);
      syncHooks(strands, activeId);
      if (ghostPoint) {
        ghost.visible = true;
        ghost.position.set(ghostPoint.x, ghostPoint.y, ghostPoint.z);
        if (ghostPoint.nx != null) {
          ghost.quaternion.setFromUnitVectors(
            outward,
            aim.set(ghostPoint.nx, ghostPoint.ny, ghostPoint.nz).normalize(),
          );
        }
      } else {
        ghost.visible = false;
      }
      controls.update();
      composer.render();
    },
  };
}
