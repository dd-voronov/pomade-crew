# H00 — The engine's own packages, types and tests

**What:** a `package.json` with a lockfile for npm, the settings of the type check and of the tests, and what git leaves out of `engine/`.

**Why:** Infinitary installs with pnpm and builds a desktop app; Crew installs the core alone, with npm, in exactly the versions of Infinitary's lockfile. Of its groups of tests the one in a browser window is left out: it draws the window, which is not taken.

**Infinitary's files it changes:** `vitest.config.ts`. New: `package.json`, `package-lock.json` (both written by `npm run engine:packages`), `tsconfig.json`, `types/electron.d.ts`, `.gitignore`.

**Its test:** `npm run engine:typecheck` and `npm run engine:test`; `engine:packages` compares every package the lockfile installs with Infinitary's lockfile.
