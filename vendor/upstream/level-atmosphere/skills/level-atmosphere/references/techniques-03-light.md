# 14–19 · Light & air

Where do light, shadow and airborne detail come from? Each example is a starting point. Use the existing place, units and projection. “Extension” indicates an extrapolation. For the evidence behind the source numbers see [sources](sources.md).

### 14 · Light with a visible source

The room glows without an apparent cause. Match each local pool of light to the visible source that casts it.

- **2D** — Fit the lit patch on a wall to a lantern sprite.
- **3D** — Keep the light pool with a moving inspection lamp while fixed wall lights stay put.
- **Isolate** — Switch only the source. Check nearby receivers and occluded surfaces.
- **Check** — Can viewers point to the source, and does its pool disappear when it goes dark?
- **Create** — Trace each light to a receiver. At dawn or dusk, test whether a local fixture still serves a sheltered surface. Check that the apparent ray has a plausible opening.
- Sources S16, S17, S50 · Paired

### 15 · Selective backlighting

Background light washes out nearby silhouettes. Limit the light to the depth layers it should reach.

- **2D** — Keep foreground reeds dark against a lit lagoon.
- **3D** — Light the wall behind a row of hanging tools while the tools remain in shadow.
- **Isolate** — Keep the light fixed. Vary its receiving layers or masks.
- **Check** — Are the near silhouettes still distinct when the background light peaks?
- **Finish** — Test the bright layer behind the full player path and behind the decisive gesture. Use a local value change or a mask where needed. Compare with the backlight disabled and preserve the source direction.
- Sources S16, S52, S54, S63 · 2D first

### 16 · Shadows that match the caster

Cast shadows contradict the shape of the scenery. Make the shadow follow the visible outline of the object.

- **2D** — Replace a rectangular tree-card shadow with one cut to the canopy.
- **3D** — Match a moving lattice shadow to an actual slatted screen.
- **Isolate** — Use the same light direction and object shape. Change only the shadow proxy.
- **Check** — Can viewers pair the shadow with its source as the light moves?
- **Create** — Verify that caster shape, supports, openings and blockers explain the shadow from the play view. Hold sun angle fixed while changing the caster.
- Sources S17, S50 · 3D first

### 17 · One daylight clock

The sky shows evening while shadows still suggest noon. Use one time reference for the sky, light direction and shadow length.

- **2D** — Align the sun sprite and long roof shadows at dusk.
- **3D** — Align sunlight through canopy gaps with the sky and shadows.
- **Isolate** — Hold weather fixed. Scrub the clock across the transition.
- **Check** — Check dawn, noon, dusk and the transition across midnight for contradictions.
- **Create** — Compare natural and artificial illumination through the transition. Keep the same daylight direction across layers and check that remaining local lights have a reason to stay on.
- Sources S08, S17, S18, S50 · Paired

### 18 · Low and localized fog

A uniform veil hides the whole scene. Constrain mist to the low or local area that produces it.

- **2D** — Mask mist to the bottom of a ravine behind the path.
- **3D** — Keep a bank of fog inside a hollow below the bridge.
- **Isolate** — Hold distance haze fixed. Separate height from distance at two equal-depth points.
- **Check** — At equal viewing distance, is the hollow misty while the ridge stays clear?
- Sources S18, S19 · 3D first

### 19 · Airborne material

Particles look like dirt stuck to the screen. Tie suspended matter to a plausible source and volume.

- **2D** — Keep flour dust above the bakery worktop in world coordinates.
- **3D** — Let sawdust drift out of a mill vent into the yard.
- **Isolate** — Keep emission rate constant. Move the emission point and bound the falloff.
- **Check** — Pan both ways and stop. Does the material stay near its source?
- **Create** — Follow visible particles from emission through drift to a plausible exit or settling point. Keep the landing area consistent with any deposited material.
- Sources S02, S19 · 3D first
