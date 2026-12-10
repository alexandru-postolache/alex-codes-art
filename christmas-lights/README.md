# Christmas Lights

Hang glowing strands on a small night exterior. Click the wall, the eaves, or the window to drop hooks. Each span rests as a catenary: tighter tension pulls it toward a straight line, and slack lets it droop. Drag the cable and it swings on a verlet rope, then settles back onto that curve.

## Run it

From the repository root:

```bash
python3 -m http.server 8081
```

Open http://localhost:8081/christmas-lights/

The page loads Three.js from a CDN.

Check the cable math with:

```bash
node --test christmas-lights/test/*.test.mjs
```

## How to hang lights

- Click a surface to drop the next hook. The cable and bulbs appear as soon as there are two.
- Drag a hook to slide it. Drag the cable to tug it.
- Tension, spacing, color, and twinkle apply to the strand selected in the list.
- New strand starts a fresh run. Example on the eaves drops a swag you can edit.
- Undo, or Backspace, removes the last edit. Right-drag orbits the house. Scroll zooms.

## Tension

The resting curve is the catenary of a cable whose length is the straight span plus some slack. Tension only changes that slack. While you hold the cable, or while it is still moving, a position-based rope with the same segment lengths carries the swing. Hooks stay pinned to the house, and the cable is pushed back out of the walls, door, sill, and roof. Once the motion dies, the strand eases onto the analytic curve so the sag readout matches the line you see.
