---
doc: docs/ARCHITECTURE.md
audience: engineers, agents
holds: the map of Crew — what it is, its stack, the repo layout, how it meets the platform
kind: reference
---

# pomade-crew — architecture

Crew is a Pomade app: an app folder (`dist/`) that Pomade serves and shows in a tab. It talks to Pomade
only through the Host API (`../Pomade/docs/HOST-API.md`), with `pomade-kit`'s SDK.

## Stack

TypeScript, React 19, Vite; `pomade-kit` for the SDK, the design tokens and the fake host; Vitest for unit
tests, Playwright for e2e.

## Repo layout

| Path | What |
|---|---|
| `app/` | the app's static files: `manifest.json`, the icon |
| `src/app.ts` | Crew's name and version, read from the manifest |
| `src/ui/` | the tab |
| `scripts/build.mjs` | builds `dist/` and checks the manifest |
| `e2e/` | the specs, and the harness that hosts Crew in the kit's fake host |

The modules are in [modules](modules/index.md).
