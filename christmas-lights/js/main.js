import * as THREE from "three";
import { bulbFractions, formatLength, sagOf, tensionName } from "./catenary.js";
import { resolveOutside } from "./collide.js";
import {
  blendTowardTarget,
  buildChain,
  hookPosition,
  meanSquareSpeed,
  meanTargetError,
  refreshChain,
  shouldSettle,
  snapChain,
  stepRope,
} from "./rope.js";
import { createView } from "./view.js";

const defaults = {
  tension: 0.62,
  spacing: 0.2,
  palette: "classic",
  color: "#e23b3b",
  twinkle: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
};

const strands = [];
const history = [];
let nextId = 1;
let activeId = 0;
let gesture = null;
let ghostPoint = null;
let physicsTime = 0;

const panel = document.querySelector("#panel");
const tensionInput = document.querySelector("#tension");
const spacingInput = document.querySelector("#spacing");
const tensionLabel = document.querySelector("#tension-label");
const spacingLabel = document.querySelector("#spacing-label");
const sagLabel = document.querySelector("#sag-label");
const strandNote = document.querySelector("#strand-note");
const colorInput = document.querySelector("#color");
const colorRow = document.querySelector("#color-row");
const twinkleInput = document.querySelector("#twinkle");
const strandList = document.querySelector("#strand-list");
const statusTitle = document.querySelector("#status-title");
const statusBody = document.querySelector("#status-body");
const undoButton = document.querySelector("#undo");
const removeButton = document.querySelector("#remove-pin");
const deleteButton = document.querySelector("#delete-strand");
const paletteButtons = [...document.querySelectorAll("[data-palette]")];

const view = createView(document.querySelector("#viewport"));
const pointer = new THREE.Vector2();
const rayPoint = new THREE.Vector3();
const plane = new THREE.Plane();
const planeHit = new THREE.Vector3();
const cameraDir = new THREE.Vector3();

tensionInput.value = String(defaults.tension);
spacingInput.value = String(defaults.spacing);
colorInput.value = defaults.color;
twinkleInput.checked = defaults.twinkle;

function active() {
  return strands.find((strand) => strand.id === activeId) || null;
}

function capture() {
  return {
    nextId,
    activeId,
    strands: strands.map((strand) => ({
      id: strand.id,
      tension: strand.tension,
      spacing: strand.spacing,
      palette: strand.palette,
      color: strand.color,
      twinkle: strand.twinkle,
      pins: strand.pins.map((pin) => ({ ...pin })),
    })),
  };
}

function applyCapture(snap) {
  strands.splice(0, strands.length);
  for (const data of snap.strands) {
    strands.push({
      ...data,
      pins: data.pins.map((pin) => ({ ...pin })),
      chain: buildChain(data.pins, data.tension),
      live: false,
      calm: 0,
      grabbing: false,
    });
  }
  nextId = snap.nextId;
  activeId = snap.activeId;
  syncPanel();
}

function pushUndo() {
  history.push(capture());
  if (history.length > 60) history.shift();
  syncButtons();
}

function undo() {
  const snap = history.pop();
  if (!snap) return;
  applyCapture(snap);
}

function makeStrand() {
  const strand = {
    id: nextId,
    tension: defaults.tension,
    spacing: defaults.spacing,
    palette: defaults.palette,
    color: defaults.color,
    twinkle: defaults.twinkle,
    pins: [],
    chain: buildChain([], defaults.tension),
    live: false,
    calm: 0,
    grabbing: false,
  };
  nextId += 1;
  return strand;
}

function ensureActive() {
  let strand = active();
  if (strand) return strand;
  strand = makeStrand();
  strands.push(strand);
  activeId = strand.id;
  return strand;
}

function rebuild(strand) {
  strand.chain = buildChain(strand.pins, strand.tension);
  strand.live = false;
  strand.calm = 0;
  strand.grabbing = false;
  strand.settling = false;
  strand.releaseFrames = 0;
}

function retarget(strand) {
  if (strand.pins.length < 2) {
    rebuild(strand);
    return;
  }
  if (!refreshChain(strand.chain, strand.pins, strand.tension)) rebuild(strand);
}

function syncButtons() {
  const strand = active();
  undoButton.disabled = history.length === 0;
  removeButton.disabled = !strand || strand.pins.length === 0;
  deleteButton.disabled = strands.length === 0;
}

function syncPanel() {
  const strand = active();
  const source = strand || defaults;
  tensionInput.value = String(source.tension);
  spacingInput.value = String(source.spacing);
  colorInput.value = source.color;
  twinkleInput.checked = source.twinkle;
  for (const button of paletteButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.palette === source.palette));
  }
  colorRow.hidden = source.palette !== "single";
  tensionLabel.textContent = tensionName(Number(source.tension));
  spacingLabel.textContent = formatLength(Number(source.spacing));
  renderStrandList();
  syncButtons();
  writeStatus();
}

function renderStrandList() {
  strandList.replaceChildren();
  if (strands.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "None yet";
    strandList.append(empty);
    return;
  }
  for (const strand of strands) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = strand.id === activeId ? "is-active" : "";
    const bulbs = strand.chain.particles.length > 1 ? bulbFractions(strand.chain.targets, strand.spacing).length : 0;
    button.textContent = `Strand ${strand.id} · ${strand.pins.length} hooks · ${bulbs} bulbs`;
    button.addEventListener("click", () => {
      activeId = strand.id;
      syncPanel();
    });
    item.append(button);
    strandList.append(item);
  }
}

function visibleSag(strand) {
  if (!strand || strand.chain.particles.length < 2) return null;
  let max = 0;
  let start = 0;
  const points = strand.chain.particles;
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].pin < 0) continue;
    max = Math.max(max, sagOf(points.slice(start, i + 1)));
    start = i;
  }
  return max;
}

function writeStatus(hover) {
  const strand = active();
  const hooks = strands.reduce((sum, item) => sum + item.pins.length, 0);
  if (hover) {
    statusTitle.textContent = hover;
    statusBody.textContent = hover === "Cable" || hover === "Hook"
      ? "Drag to tug the cable, or drag a hook along the house."
      : "Click to drop a hook on this surface.";
    return;
  }
  if (hooks === 0) {
    statusTitle.textContent = "Hang a strand";
    statusBody.textContent = "Click the wall, the eaves, or the window.";
    sagLabel.textContent = "—";
    strandNote.textContent = "The next click starts a strand.";
    return;
  }
  const count = strand ? strand.pins.length : 0;
  statusTitle.textContent = count ? `${count} hooks on strand ${strand.id}` : `Strand ${strand?.id ?? ""}`;
  statusBody.textContent = "Drag the cable to tug it. Right-drag to look around.";
  const sag = visibleSag(strand);
  sagLabel.textContent = sag == null ? "—" : formatLength(sag);
  strandNote.textContent = strand
    ? `${strand.pins.length} hooks · ${tensionName(strand.tension).toLowerCase()}`
    : "Select a strand.";
}

function setPointer(event) {
  const rect = view.canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  view.raycaster.setFromCamera(pointer, view.camera);
}

function pick(event, surfaceOnly = false) {
  setPointer(event);
  const ray = view.raycaster.ray;
  if (surfaceOnly) return surfaceHit();

  let pinHit = null;
  let pinDistance = 0.085;
  for (const strand of strands) {
    for (let index = 0; index < strand.pins.length; index += 1) {
      const at = hookPosition(strand.pins[index]);
      rayPoint.set(at.x, at.y, at.z);
      const dist = ray.distanceToPoint(rayPoint);
      if (dist < pinDistance) {
        pinDistance = dist;
        pinHit = { kind: "pin", strand, index };
      }
    }
  }
  if (pinHit) return pinHit;

  let cableHit = null;
  let cableDistance = 0.11 ** 2;
  const start = new THREE.Vector3();
  const end = new THREE.Vector3();
  const onSeg = new THREE.Vector3();
  for (const strand of strands) {
    const points = strand.chain.particles;
    for (let i = 0; i < points.length - 1; i += 1) {
      start.set(points[i].x, points[i].y, points[i].z);
      end.set(points[i + 1].x, points[i + 1].y, points[i + 1].z);
      const dist = ray.distanceSqToSegment(start, end, null, onSeg);
      if (dist < cableDistance) {
        cableDistance = dist;
        const particle = onSeg.distanceTo(start) < onSeg.distanceTo(end) ? i : i + 1;
        const free = points[particle].pin < 0 ? particle : (points[i].pin < 0 ? i : i + 1);
        cableHit = { kind: "cable", strand, particle: points[free].pin < 0 ? free : particle };
      }
    }
  }
  if (cableHit) return cableHit;
  return surfaceHit();
}

function surfaceHit() {
  const hits = view.raycaster.intersectObjects(view.pickables, false);
  if (hits.length === 0 || !hits[0].face) return null;
  const hit = hits[0];
  const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
  let surface = hit.object.userData.surface || "House";
  if (surface === "Eaves" && normal.y > 0.45) surface = "Roof";
  return {
    kind: "surface",
    surface,
    pin: {
      x: hit.point.x,
      y: hit.point.y,
      z: hit.point.z,
      nx: normal.x,
      ny: normal.y,
      nz: normal.z,
    },
  };
}

function addPin(pin) {
  pushUndo();
  const strand = ensureActive();
  if (strand.pins.length) {
    const last = hookPosition(strand.pins.at(-1));
    const next = hookPosition(pin);
    const gap = Math.hypot(next.x - last.x, next.y - last.y, next.z - last.z);
    if (gap < 0.08) {
      history.pop();
      syncButtons();
      statusTitle.textContent = "Too close";
      statusBody.textContent = "Drop the next hook a little farther along the house.";
      return;
    }
  }
  strand.pins.push(pin);
  rebuild(strand);
  syncPanel();
}

function removeLast() {
  const strand = active();
  if (!strand || strand.pins.length === 0) return;
  pushUndo();
  strand.pins.pop();
  rebuild(strand);
  syncPanel();
}

function deleteStrand() {
  const strand = active();
  if (!strand) return;
  pushUndo();
  const index = strands.findIndex((item) => item.id === strand.id);
  strands.splice(index, 1);
  activeId = strands[Math.max(0, index - 1)]?.id ?? 0;
  syncPanel();
}

function newStrand() {
  const strand = active();
  if (strand && strand.pins.length === 0) return;
  pushUndo();
  const created = makeStrand();
  strands.push(created);
  activeId = created.id;
  syncPanel();
}

function hangExample() {
  pushUndo();
  const strand = makeStrand();
  strand.tension = 0.58;
  const xs = [-2.15, -0.7, 0.75, 2.2];
  for (const x of xs) {
    strand.pins.push({ x, y: 3.14, z: 0.84, nx: 0, ny: 0, nz: 1 });
  }
  strand.chain = buildChain(strand.pins, strand.tension);
  strands.push(strand);
  activeId = strand.id;
  syncPanel();
}

function beginCable(hit) {
  const strand = hit.strand;
  activeId = strand.id;
  strand.live = true;
  strand.calm = 0;
  strand.grabbing = true;
  strand.settling = false;
  strand.releaseFrames = 0;
  const particle = strand.chain.particles[hit.particle];
  particle.grab = true;
  particle.gx = particle.x;
  particle.gy = particle.y;
  particle.gz = particle.z;
  view.camera.getWorldDirection(cameraDir);
  plane.setFromNormalAndCoplanarPoint(cameraDir, new THREE.Vector3(particle.x, particle.y, particle.z));
  syncPanel();
  return particle;
}

function dragCable() {
  if (!gesture?.particle) return;
  if (!view.raycaster.ray.intersectPlane(plane, planeHit)) return;
  const probe = {
    x: planeHit.x,
    y: planeHit.y,
    z: planeHit.z,
    px: planeHit.x,
    py: planeHit.y,
    pz: planeHit.z,
  };
  resolveOutside(probe);
  const particle = gesture.particle;
  particle.gx = probe.x;
  particle.gy = probe.y;
  particle.gz = probe.z;
}

function dragPin(event) {
  const hit = pick(event, true);
  if (!hit || hit.kind !== "surface") return;
  const strand = gesture.strand;
  strand.pins[gesture.index] = hit.pin;
  retarget(strand);
  strand.live = true;
  strand.calm = 0;
}

function onPointerDown(event) {
  if (event.button !== 0) return;
  const hit = pick(event);
  gesture = {
    x: event.clientX,
    y: event.clientY,
    hit,
    moved: false,
    particle: null,
    strand: null,
    index: -1,
    undo: false,
  };
  if (hit?.kind === "cable") {
    event.preventDefault();
    event.stopPropagation();
    view.controls.enabled = false;
    view.canvas.setPointerCapture(event.pointerId);
    gesture.strand = hit.strand;
    const particle = hit.strand.chain.particles[hit.particle];
    if (particle.pin < 0) gesture.particle = beginCable(hit);
    else {
      activeId = hit.strand.id;
      syncPanel();
    }
  } else if (hit?.kind === "pin") {
    event.preventDefault();
    event.stopPropagation();
    view.controls.enabled = false;
    gesture.strand = hit.strand;
    gesture.index = hit.index;
    activeId = hit.strand.id;
    view.canvas.setPointerCapture(event.pointerId);
    syncPanel();
  }
}

function onPointerMove(event) {
  if (!gesture) {
    const hit = pick(event);
    ghostPoint = null;
    if (hit?.kind === "cable") {
      view.canvas.style.cursor = "grab";
      writeStatus("Cable");
    } else if (hit?.kind === "pin") {
      view.canvas.style.cursor = "grab";
      writeStatus("Hook");
    } else if (hit?.kind === "surface") {
      view.canvas.style.cursor = "crosshair";
      ghostPoint = hookPosition(hit.pin);
      writeStatus(hit.surface);
    } else {
      view.canvas.style.cursor = "";
      writeStatus();
    }
    return;
  }
  const moved = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
  if (moved > 4) gesture.moved = true;
  if (gesture.particle) {
    view.canvas.style.cursor = "grabbing";
    setPointer(event);
    dragCable();
  } else if (gesture.index >= 0 && gesture.moved) {
    if (!gesture.undo) {
      pushUndo();
      gesture.undo = true;
    }
    dragPin(event);
    view.canvas.style.cursor = "grabbing";
  }
}

function onPointerUp(event) {
  if (!gesture || event.button !== 0) return;
  const hit = gesture.hit;
  if (gesture.particle && !gesture.moved) {
    gesture.particle.grab = false;
    gesture.particle.px = gesture.particle.x;
    gesture.particle.py = gesture.particle.y;
    gesture.particle.pz = gesture.particle.z;
    gesture.strand.grabbing = false;
    activeId = gesture.strand.id;
  } else if (gesture.particle) {
    gesture.particle.grab = false;
    gesture.strand.grabbing = false;
  } else if (!gesture.moved && hit?.kind === "surface") {
    addPin(hit.pin);
  } else if (!gesture.moved && hit?.kind === "pin") {
    activeId = hit.strand.id;
  } else if (!gesture.moved && !hit) {
    statusTitle.textContent = "Missed the house";
    statusBody.textContent = "Click the wall, the eaves, or the window.";
  }
  view.controls.enabled = true;
  gesture = null;
  view.canvas.style.cursor = "";
  syncPanel();
}

view.canvas.addEventListener("pointerdown", onPointerDown, { capture: true });
view.canvas.addEventListener("pointermove", onPointerMove);
window.addEventListener("pointerup", onPointerUp);
view.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
view.canvas.addEventListener("pointerleave", () => {
  if (!gesture) {
    ghostPoint = null;
    view.canvas.style.cursor = "";
    writeStatus();
  }
});

document.querySelector("#new-strand").addEventListener("click", newStrand);
document.querySelector("#example").addEventListener("click", hangExample);
undoButton.addEventListener("click", undo);
removeButton.addEventListener("click", removeLast);
deleteButton.addEventListener("click", deleteStrand);
document.querySelector("#panel-toggle").addEventListener("click", () => {
  panel.classList.toggle("is-hidden");
});

function armSlider(input, apply) {
  let armed = false;
  input.addEventListener("pointerdown", () => {
    armed = false;
  });
  input.addEventListener("input", () => {
    const strand = active();
    if (!strand) {
      apply(defaults);
      syncPanel();
      return;
    }
    if (!armed) {
      pushUndo();
      armed = true;
    }
    apply(strand);
    syncPanel();
  });
}

armSlider(tensionInput, (strand) => {
  strand.tension = Number(tensionInput.value);
  if (strand.pins) {
    retarget(strand);
    if (strand.pins.length >= 2) {
      strand.live = true;
      strand.calm = 0;
    }
  }
});

armSlider(spacingInput, (strand) => {
  strand.spacing = Number(spacingInput.value);
});

for (const button of paletteButtons) {
  button.addEventListener("click", () => {
    const strand = active() || defaults;
    if (strand.palette === button.dataset.palette && strand !== defaults) return;
    if (strand.pins) pushUndo();
    strand.palette = button.dataset.palette;
    if (!strand.pins) defaults.palette = strand.palette;
    syncPanel();
  });
}

colorInput.addEventListener("input", () => {
  const strand = active();
  if (!strand) {
    defaults.color = colorInput.value;
    return;
  }
  if (colorInput.dataset.armed !== "yes") {
    pushUndo();
    colorInput.dataset.armed = "yes";
  }
  strand.color = colorInput.value;
  strand.palette = "single";
  syncPanel();
});
colorInput.addEventListener("pointerdown", () => {
  colorInput.dataset.armed = "";
});

twinkleInput.addEventListener("change", () => {
  const strand = active();
  if (!strand) {
    defaults.twinkle = twinkleInput.checked;
    return;
  }
  pushUndo();
  strand.twinkle = twinkleInput.checked;
  syncPanel();
});

window.addEventListener("keydown", (event) => {
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA") return;
  const key = event.key.toLowerCase();
  if ((event.metaKey || event.ctrlKey) && key === "z") {
    event.preventDefault();
    undo();
  } else if (event.key === "Backspace" || event.key === "Delete") {
    event.preventDefault();
    removeLast();
  } else if (key === "n") {
    newStrand();
  } else if (key === "h") {
    panel.classList.toggle("is-hidden");
  }
});

function simulate(dt, now) {
  physicsTime += Math.min(dt, 0.05);
  let steps = 0;
  while (physicsTime >= 1 / 60 && steps < 3) {
    physicsTime -= 1 / 60;
    steps += 1;
    for (const strand of strands) {
      if (!strand.live || strand.pins.length < 2) continue;
      if (strand.grabbing) {
        strand.releasedAt = 0;
        strand.settling = false;
        strand.calm = 0;
        const hooks = strand.pins.map((pin) => hookPosition(pin));
        stepRope(strand.chain.particles, hooks, strand.chain.rest, {
          dt: 1 / 60,
          iterations: 28,
          damping: 0.99,
          collide: resolveOutside,
        });
        continue;
      }
      if (!strand.releasedAt) strand.releasedAt = now;
      if (strand.settling || shouldSettle(now - strand.releasedAt, meanSquareSpeed(strand.chain.particles))) {
        strand.settling = true;
        blendTowardTarget(strand.chain, 0.4);
        strand.calm += 1;
        if (strand.calm > 6 || meanTargetError(strand.chain) < 0.015) {
          snapChain(strand.chain);
          strand.live = false;
          strand.settling = false;
          strand.calm = 0;
        }
        continue;
      }
      const hooks = strand.pins.map((pin) => hookPosition(pin));
      stepRope(strand.chain.particles, hooks, strand.chain.rest, {
        dt: 1 / 60,
        iterations: 28,
        damping: 0.99,
        collide: resolveOutside,
      });
    }
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  simulate(dt, now);
  const sag = visibleSag(active());
  sagLabel.textContent = sag == null ? "—" : formatLength(sag);
  view.render(strands, activeId, now / 1000, dt, gesture ? null : ghostPoint);
  requestAnimationFrame(frame);
}

syncPanel();
requestAnimationFrame(frame);
