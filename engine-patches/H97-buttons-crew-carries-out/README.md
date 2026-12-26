# H97 — A card's button never ends in nothing

**What:**

- `emit_card` has no effect that opens a place of the app: no Choose folder, no sign-in. The one it keeps is a crewmate's page in its browser. A call with another is refused, and told to ask in words and to give the choice as an action without an effect (`refusalHints` in `cardTool.ts`).
- The host names the places it has no page for (`leftOut.opens`). A press of a button that leads to one, on an older card or one of the app's own, is a reply: whoever answers the card reads the button's label, what was written beside it and that nothing opened (`answerUnopened` in `cardActions.ts`). The card and its task stay open. A card of the app's own that nobody answers tells the first mate.
- The first mate's rule on a project it does not have: say whose it is, or that its group has none, and look for it nowhere. A sign-in is asked for in words, also in the ways a "Not signed in" refusal names (`signInRefusal.ts`).

With nothing in `opens`, a press is Infinitary's.

**Why:** Infinitary's window opens these places; Crew's has none of them. The owner pressed "Sign in to GitHub" on a first mate's card: the card was answered, its task closed as done, and the first mate heard nothing.

**Infinitary's files it changes:** `src/core/leftOut.ts` (of patch `H42`); `cardActions.ts` and `captainWakes.ts` in `src/core/orchestrator/`; `cardTool.ts` and `piResources.ts` in `src/core/pi/`; `src/core/prompts/cardContract.ts`; `src/core/forge/signInRefusal.ts`; `src/core/tasks/taskGraph.ts` (the type of a way out). The tests that quote the changed words: `src/core/pi/piResources.firstmate.test.ts`, `src/core/claude/claudeToolSurface.test.ts`.

**Its test:** `src/crewHost/cardButtons.test.ts`.
