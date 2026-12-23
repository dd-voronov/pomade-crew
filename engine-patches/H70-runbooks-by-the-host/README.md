# H70 — Runbooks the host keeps

**What:** a host may keep the runbooks' switches and the person's own runbooks itself (`runbooks` in the host seam, `src/core/runbooks/hostRunbooks.ts`). The core then reads and saves the switches there in place of its settings, looks for the person's own in the host's folder in place of the personal workspace, and hears when another core of the host's changed them. The person's own serve whatever `disablePersonalResources` says, which goes on keeping out the skills and instructions of their home. The host may refuse to keep a switch, with a sentence; nothing changed then. The first mate's action `runbook-copy` speaks of the captain's own runbooks and has a crewmate edit a copy. A host that gives nothing has Infinitary's behaviour, but for these words.

**Why:** Crew runs a core for each group, and a runbook is one choice for all of them, made in Crew's settings or by any first mate. Crew makes no personal workspace, and its Owner may still have runbooks of their own.

**Infinitary's files it changes:** in `src/core/`: `host.ts`, `runbooks/homeRunbooks.ts`, `runbooks/runbooks.ts`; in `src/shared/`: `actions.ts`. New: `src/core/runbooks/hostRunbooks.ts`. Crew's side comes in through `src/crewHost/` (`entry.ts`, `host.ts`).

**Its test:** `src/core/runbooks/hostRunbooks.test.ts`.
