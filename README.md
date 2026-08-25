# Standio — 3D Event Stand Review

A startup-style web app to preview event stands in 3D (GLB), pin contextual
comments on the model, and collect approvals from your team in real time.

## Features

- **3D preview** — Three.js viewer with PBR lighting (RoomEnvironment IBL),
  soft shadows, orbit/zoom controls, auto-rotate, camera fly-to, PNG snapshots.
- **GLB assets** — loads any `.glb` stand:
  - drag & drop onto the viewport,
  - *Replace* button (file picker, up to 30 MB),
  - load from a URL,
  - uploaded models are stored server-side and **broadcast live to every
    connected client**.
- **Model versions** — every upload is kept as a version (30 max). Switch
  the active model, **compare two versions side-by-side (A/B view)** with
  floating labels and auto-framed camera, or delete old versions — all
  synced live.
- **Measurement tool** — press `M` (or the Measure button), click two
  points on the stand, get the real-world distance in meters with a
  persistent 3D dimension line.
- **Comment pins** — click anywhere on the stand to drop a numbered 3D pin.
  Pins project onto the model in real time; comments can be resolved,
  relocated in 3D, or deleted. All synced live across users.
- **Approvals** — each user records *Approve* or *Request changes* with an
  optional note. The banner shows the overall state (In review / Approved /
  Changes requested) and a live per-reviewer list.
- **Standio AI** — heuristic design review of the loaded GLB: height
  compliance, brand palette punch, counter ergonomics, signage hierarchy,
  sparse-stand detection. Findings can be pinned straight onto the model.
- **Live multi-user** — custom zero-dependency WebSocket server (no `ws` npm
  package): presence avatars, instant sync, state persisted to
  `data/state.json`, outbox buffering on the client when offline.
- **Silicon Valley UI** — clean white surfaces, Inter typography, hairline
  borders, indigo→violet gradient accents, pill tabs, toasts, modals,
  keyboard shortcuts (`C` comment, `M` measure, `R` reset view, `Esc` close).

## Run

```bash
npm install            # three + esbuild
python3 tools/make_glb.py          # regenerate the default stand asset
npx esbuild public/app.js --bundle --minify --format=iife \
  --target=es2020 --outfile=public/app.bundle.js
node server.js                 # http://localhost:8080
```

Open the URL in a couple of browser windows/tabs (or share the link) to see
live collaboration: comments, approvals, presence and model swaps sync
instantly.

## Project layout

```
server.js               zero-dependency HTTP + WebSocket server
public/index.html       app shell
public/styles.css       design system
public/app.js           Three.js viewer, comments, approvals, AI, WS client
public/app.bundle.js    bundled build (esbuild)
public/models/          GLB assets (default stand + uploads)
tools/make_glb.py       generates public/models/event_stand.glb (stdlib only)
tools/wstest.js         WebSocket protocol smoke test
data/state.json         persisted comments/approvals/model (created at runtime)
```

## WebSocket protocol (JSON)

client → server: `hello`, `comment:add`, `comment:update`, `comment:delete`,
`approval:set`, `model:set-active`, `model:delete`
server → client: `init`, `presence`, `event` (with `kind`), `models`
(version list + active model)
