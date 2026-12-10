# Christmas Lights

Hang glass bulbs on a brick wall at night. Click the wall to drop hooks. Each span rests as a catenary: tighter tension pulls it toward a straight line, and slack lets it droop. Drag the wire and it swings, then settles back onto that curve.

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

- Click the brick to drop the next hook. The wire and bulbs appear as soon as there are two.
- Drag a hook to slide it. Drag the wire to tug it.
- Tension, spacing, color, and blink apply to the strand selected in the tag.
- New starts a fresh run. Sample hangs a swag you can edit.
- Undo, or Backspace, removes the last edit. Right-drag looks along the wall. Scroll zooms.

## Tension

The resting curve is the catenary of a cable whose length is the straight span plus some slack. Tension only changes that slack. While you hold the wire, or while it is still moving, a position-based rope with the same segment lengths carries the swing. Hooks stay on the wall, and the cable is pushed back out of the brick. Once the motion dies, the strand eases onto the analytic curve so the sag readout matches the line you see.
