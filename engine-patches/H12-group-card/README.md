# H12 — A choice on a card the host carries out

**What:** a host may carry out a choice on the first mate's card itself (`HostCapabilities.cardChoices`, typed in `src/core/orchestrator/hostCardChoices.ts`). Before such a card is shown, `emit_card` asks it whether it can (`refusal`), and gives the first mate its reason when not. When the captain presses the choice in the app's own chrome, the host does it (`chosen`) and says what came of it; the first mate reads that in the wake of the press. A press that comes from a card's own script does nothing. With nothing given, a choice goes back to the first mate alone, as in Infinitary.

**Why:** a group's document is the Owner's, and changes only in the words they saw and pressed yes to. Written by code from the card, nothing is left for a model to copy wrongly. The document, the form of the card and the writing are Crew's (`src/backend/groupDocumentCard.ts` in Crew's code).

**Infinitary's files it changes:** in `src/core/`: `host.ts`, and in `orchestrator/`: `captainWakes.ts`, `cardActions.ts`, `crewSupervisor.ts`, `crewSupervisorOptions.ts`, `firstmateTools.ts`, `homeCrew.ts`; and `tests/helpers/crewHarness.ts`, `tests/helpers/firstmateHarness.ts`. New: `src/core/orchestrator/hostCardChoices.ts`.

**Its test:** `src/core/orchestrator/hostCardChoices.test.ts`, with Crew's module over a real document.
