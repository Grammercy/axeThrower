# Axe throwing

Three release speeds, one throwing technique. At 2 m the axes have turned **181.9°, 179.7° and 179.6°**.

[**Run the simulation**](https://grammercy.github.io/axeThrower/) · [Download the offline ZIP](https://github.com/Grammercy/axeThrower/archive/refs/heads/gh-pages.zip) · [8-second preview](https://grammercy.github.io/axeThrower/exports/time-distance.mp4) · [31-second film with sound](https://grammercy.github.io/axeThrower/exports/axe-throw.mp4)

[![Three wireframe throwers with the axes lined up at two metres at 8, 12 and 16 m/s](assets/overview.png)](https://grammercy.github.io/axeThrower/)

Three throwers share a release line. Each has a 4 m lane and a target centred 1.58 m above the ground. On wide screens **Overview** looks across the throwing arms from 14° off a direct side view and 11.6° above horizontal. The throwers, trajectories and instruments use the same speed scale. Equal speeds have the same colour.

## Compare the throws

1. Press **Space** in **Time**. The slow swing starts first. All three axes leave the hand together. Click the end of the coral line on the timeline to stop at the first impact. The three axes have travelled 1.96, 3.00 and 4.00 m.
2. Press **D** or select **Distance**. Watch the axes move along their paths until they line up at 1.96 m. Click the white midpoint tick to compare at 2.00 m. The axes have turned 181.9°, 179.7° and 179.6°.
3. Choose **Side**. The orthographic camera looks straight across the lanes. Equal positions and orientations overlap exactly. Enable **Axe poses** in the layers menu and scrub before release to compare quarter points.
4. Click a dial and scrub through the swing. The leader at the elbow shows flexion measured from a straight arm. The dial follows the shaft while the numerical turn and travel both start at release. Click the speed to inspect launch angle and spin.
5. Return to **Overview** and switch **Spin** from **Linked** to **Fixed**. Click the midpoint again. With the same angular speed in every lane the slow axe turns much farther. Press **R** to restore the experiment.

Switching between **Time** and **Distance** retimes each lane along the solved stroke and flight over 0.68 seconds. In **Distance** the swing phases match before release and the horizontal distances match afterwards, up to first contact. Switching again during the move reverses it from the current pose. Playback and audio resume together if the simulation was running. The system’s reduced-motion setting skips camera and clock transitions.

Click another dial to swing the camera boom across the lanes. All three throwers remain in the scene. The adjacent lanes dim and can move out of frame. Drag in the tracking view to orbit the selected subject. Click the active dial to return to **Overview**.

The solver chooses a release angle for each throw. These are the model's default results, rounded at first contact.

| Thrower | Release speed | Launch angle | Horizontal speed | Spin | Flight | Turn | Turn per metre |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mint | 8 m/s | 12.0° | 7.83 m/s | 12.42 rad/s | 0.511 s | 363.6° | 91.0°/m |
| Blue | 12 m/s | 1.8° | 11.99 m/s | 18.80 rad/s | 0.334 s | 359.3° | 89.8°/m |
| Coral | 16 m/s | −1.6° | 15.99 m/s | 25.07 rad/s | 0.250 s | 359.3° | 89.8°/m |

The film starts on one clock. At 7.5 s it follows the blue throw alongside the force diagrams. At 17 s the spin rates are locked. At 21.5 s the throwers repeat the linked swing in sync. The camera swings into profile at two metres and opens back out for the impacts.

## Why speed nearly cancels

The thrower turns the trunk, extends the elbow and swings the handle forward. At upright release, the horizontal velocity of the centre of mass combines the hand's forward motion and the rotation about the grip. Here ℓ is the distance from grip to centre of mass and ω is clockwise spin.

```text
vₓ = v cos α = v_hand,x + ωℓ
t = x / vₓ
θ = ωt
θ / x = ω / vₓ
```

Repeat the same path in half the time and both hand speed and spin double. The axe covers a given horizontal distance in half the time, leaving its rotation per metre unchanged. A slower throw needs a higher launch angle to reach the bullseye. That adjustment changes the horizontal component of the release velocity, which explains the small difference between lanes.

The [stroke](physics/stroke.blood) uses a prescribed hand path and an articulated body. Its reference grip of 26.5 cm and release angle of 5° are calibrated to one turn in 4 m. Changing the grip, wrist action or release posture can change this result. **Fixed** holds the middle axe's angular speed at the instant the setting is selected. A warning identifies settings that require the hand to move backwards at release.

The [pilot study by Evans and Bini](https://www.mdpi.com/2076-3417/13/14/8155) describes trunk movement in one-handed throws. The rig illustrates a possible motion. The spin law is a modelling assumption. Background reading covers [projectile motion](https://openstax.org/books/university-physics-volume-1/pages/4-3-projectile-motion) and [angular momentum](https://openstax.org/books/university-physics-volume-1/pages/11-2-angular-momentum).

[Flight](physics/flight.blood) uses uniform gravity with no drag. Weight acts through the centre of mass, so it contributes no torque about that point. Open **? → Grip and release** to see the release velocities. **? → Free-body diagrams** shows grip, free flight and contact for the tracked axe, or the middle axe in Overview. Force arrows are schematic.

[Range](physics/contact.blood) runs from the blade's leading edge at release to the board face. The centre can travel slightly more or less than this distance before the first mesh vertex touches the board. The [aiming solver](physics/aim.blood) minimises the error in height at first contact. At some combinations of grip, range and spin the handle touches first, or the closest available hit lies outside the bullseye. The simulation stops at first contact. It does not estimate penetration, rebound or sticking.

## Controls

| Action | Input |
| --- | --- |
| Play or pause | Space or the play button |
| Seek | Drag the timeline or an axe |
| Jump to release | Gold diamond |
| Switch between elapsed time and horizontal distance | D or the Time and Distance buttons |
| Track one throw and return to Overview | Click its dial |
| Orbit, pan, zoom | Drag, Shift-drag, wheel or pinch |
| Restore Overview | Double-click the scene or press 0 |
| Adjust speed, range or grip | Click the value and move the slider. Double-click the slider to reset that value |
| Adjust from the model | Drag a target for range or a velocity arrow for speed |
| Step or jump | Left and right arrows, Home and End |
| Camera, loop, sound | C, L, M. Loop is also in the playback speed menu |
| Full screen, hide controls, reset | F, H, R |
| Equations, diagrams and controls | ? |

The clock reads zero at release. Playback starts at 0.2×. Changing playback speed preserves the throw mechanics. The sound engine synthesizes fabric, footfalls, air movement and board strikes. It schedules each effect against the selected clock and mixes the three lanes in stereo.

## Build and verify

For offline playback, extract the ZIP and open `index.html`. It embeds the compiled Wasm, skinned mesh, Paper Mono and synthesis engine. Both films are in `exports/`.

To run the source locally, install the dependencies and start Vite.

```sh
npm ci
npm run dev
```

The build uses Node.js 26 and Blood 0.0.22 targeting `wasm32-unknown`. Set `BLOOD` to the compiler executable or install it in `~/.blood/bin` or on `PATH`. Browser checks and film export use Playwright with Chrome. Film export also requires FFmpeg.

| Command | Result |
| --- | --- |
| `npm run wasm` | Test, check and lint Blood, then rebuild [the Wasm module](src/flight.wasm) |
| `npm test` | Exercise the compiled module, rig, cameras, contact, synchronization and synthesis |
| `npm run export` | Type-check and bundle the standalone HTML |
| `npm run test:browser` | Check the embedded model, rendering, input, playback, stereo timing and responsive layouts |
| `node tests/browser.mjs exports/axe-throw.html` | Check the standalone file directly |
| `NO_GL=1 npm run test:browser` | Exercise the Blood software renderer in Chrome |
| `npm run verify` | Rebuild Wasm, run Node tests, build and check both browser renderers |
| `npm run film` | Render the film at 1920 × 1080, 60 fps with stereo sound |
| `npm run comparison` | Render the silent Time and Distance comparison from the offline simulation at 1280 × 800, 60 fps |

The [embedded model check](tests/embedded.mjs) reads the three slider ranges and step sizes from the shipped interface. It checks 39,711 combinations of speed, grip and distance in linked mode. All reach the board. All selectable speeds hit within 1 mm of centre at the default range and grip.

Blood computes the swing, flight, contact, camera transforms and sound waveforms. The TypeScript host poses the skin and handles input, rendering and Web Audio. The [WebGL renderer](src/gpu.ts) and [Blood fallback](physics/raster.blood) use the faces for hidden-line removal and draw only the edges. The [camera course](physics/rig.blood) uses separate aim and dolly curves inspired by [BloodGrip](https://github.com/IchoTolotos/bloodgrip).

To rebuild [the athlete](assets/athlete.bin), run `python3 scripts/athlete.py` with NumPy installed. The first run downloads the pinned [MPFB data](https://github.com/makehumancommunity/mpfb2/tree/33c2ef9af463d4e3c245026dfb5e27902584102c/src/mpfb/data) and [MakeHuman CC0 assets](https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip). See [third-party notices](THIRD_PARTY.txt) for credits and licences.
