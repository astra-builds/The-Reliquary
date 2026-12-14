# The Reliquary

A landing page for a mythical armory, told as five scenes. Each relic takes you into the next realm its own way. No backend: claims are kept in `localStorage`, and nothing is sold.

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build && npm run preview   # production build, http://127.0.0.1:4173
npm run assets     # rebuild public/art from art-src/ (needs Python with Pillow and NumPy)
```

## The story

| Scene | Transition out | Built with |
|---|---|---|
| Sealed gate: press or scroll to turn the rune rings | the door parts | layered images, GSAP |
| The draw: dolly in, insert shot, ink-painting impact frame | the blade cuts the page in two | GSAP ScrollTrigger, pre-painted canvases |
| Moon-Splitter | lightning tears a rift | `clip-path`, SVG, 2D canvas |
| Storm-Caller: hold to call lightning | the scene shatters like glass | WebGL2 vertex shader |
| Vault: six relics and four enchantments | the hall burns into vellum | WebGL2 particles and noise shader |
| Covenant: hold the wax seal | "Close the gate" returns to the start | DOM |

## Where things live

- `src/acts/` one module per scene. Each returns its own cleanup.
- `src/fx/` the WebGL2 context and its three effects, plus 2D petals, rain and lightning.
- `src/core/` motion preference, render loops that stop offscreen, satchel store, synthesised audio.
- `src/ui/` header, satchel drawer, chapter navigation.
- `src/styles/still.css` the reduced-motion (and no-JavaScript) presentation.

Scenes are tall sections with `position: sticky` stages. Neighbours overlap by one stage plus a transition window, so a transition is one stage acting on the next. Scroll lengths are the `--l*` and `--t*` variables in `src/styles/base.css`.

## Performance rules

- One WebGL context, hidden when no effect is active, so it draws nothing at rest.
- Shaders compile and textures upload in idle time, not when a scene arrives.
- Animate `transform`, `opacity` and `clip-path`. No animated `filter` or `box-shadow`: shadows and halos are baked or static.
- Anything that moves as a whole is a finished texture (the cut halves are canvases).

Measured on Intel UHD (CometLake), 1920x1080, with the current art:

| Browser | Frame time over a full scripted scroll |
|---|---|
| Chromium, frame cap off | p50 3 ms, p95 6 ms, p99 11 ms |
| Firefox, 60 Hz | p50 17 ms, p95 17 ms, p99 34 ms |

Re-measure after changing art or effects.

## Accessibility

Reduced motion (or the "Still mode" button) gives the same content as still panels. The gate can be skipped by key, scroll or button. Chapters can be jumped to from the rail or a URL hash. Sound is off until turned on.

## Art

Generated with Magnific, then graded and compressed by `scripts/build_assets.py`. `scripts/cutout.py` is a manual helper (also needs SciPy) that keyed the swordsman and katana from their studio backdrops; its usage is in the file header. Fonts: Grenze Gotisch and Spectral, self-hosted.
