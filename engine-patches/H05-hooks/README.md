# H05 — Hooks of the host's Claude Code folder alone

**What:** while the host names a Claude Code folder (patch `H03`), the hooks that run are those of its `settings.json`, read at each tool call (`src/core/hooks/hostHooks.ts`). They need no turning on. No hook of a project or of the person's own `~/.claude` runs. A hook that cannot run is left out and named in the log once. With no folder named, hooks are Infinitary's.

**Why:** Infinitary copies the hooks it finds and asks a person to turn each one on in its settings, which Crew does not have. `Agents/Crew-agent/settings.json` is the Owner's file for the crew; a project's settings come with its repository and may be anyone's.

**Infinitary's files it changes:** `src/core/hooks/homeHooks.ts`. New: `src/core/hooks/hostHooks.ts`.

**Its test:** `src/core/hooks/hostHooks.test.ts`.
