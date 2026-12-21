---
doc: docs/modules/index.md
audience: engineers, product
holds: the module map — each module's scope and where it lives in code
kind: reference
---

# Modules

A module is a real area of Crew with a home in the code. Tickets name one in `module:`; process and
project-management items use `meta`. A new area gets its row here first.

| Module | Covers | Where in code |
|---|---|---|
| `ui` | the side panel's list, the card in the tab, the settings ([cards](cards.md), "On the screen") | `src/ui/` |
| `core` | cards: the backend that writes and indexes them, and the command agents use ([cards](cards.md)) | `src/backend/`, `src/cards/`, `src/command/` |
| `process` | the ported process: Infinitary's agent-facing text held unchanged but for Crew's names, the check that proves it, and the generated pages of what each agent is told ([process](process.md)) | `src/process/`, `resources/process/`, `upstream/infinitary/`, `docs/process/` |
| `meta` | process, docs, repo setup, the test suites | `app/`, `scripts/`, `e2e/`, `src/app.ts`, the configs at the root |
