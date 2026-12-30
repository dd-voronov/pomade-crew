# H143 — A specialist's note under a team lead

**What:** a specialist whose result a team lead takes may propose a note for its later tasks, as one under the first mate does. The lead's test card shows the notes of its finished specialists, and the captain's press on it gives the host exactly those the card showed. `show_test_card` with `leave_out_notes` shows the card without them, for a captain who doesn't want them. A note that is kept is not offered again; one that could not be written is.

**Why:** the captain never sees the result card there, so the note was dropped, and the specialist learned nothing from work under a lead. The test card is the one card of a lead's task that only the captain can press.

**Infinitary's files it changes:** in `src/core/`, over `H130` and `H133`: `orchestrator/specialists.ts`, `specialistWork.ts` and `leadEnd.ts`, `pi/specialistTools.ts` and `leadTools.ts`, `prompts/specialistInstructions.ts`, `session/tools.ts`.

**Its test:** the case of a team lead in `src/core/orchestrator/specialistWork.test.ts`.
