# H95 — A reply is checked for a lasting correction once the first mate has answered it

**What:** a reply check waits until the first mate's turn on that reply has ended (`repliedSince.ts`, over the records the turn left; `turnEnded` lets the check go on). Then:

- when the first mate saved a standing direction from that very reply, or from that answer on a card, no model is asked and no turn follows;
- otherwise the question for the small model carries what the first mate said and showed about the reply (`first_mate_did`, at most 2,000 characters), and one sentence says that an instruction already saved, or offered on a card, is ordinary.

A line an owner types to a crewmate is checked at once.

**Why:** each check that comes out as "review" is a turn on the first mate's model. Asked while the first mate still answered, the small model flagged what was being saved in that very moment, and the turn ended in "Nothing more to save", the last words in the first mate's conversation.

**Infinitary's files it changes:** in `src/core/decisions/`: `correctionConsumer.ts`, `correctionQuestion.ts`, `startCorrections.ts`; in `src/core/orchestrator/`: `firstmateAgent.ts`, `firstmateAgentOptions.ts`, `homeFirstmate.ts`; `src/core/storage/askStore.ts` and `src/core/tasks/taskCapture.ts` (a reply line read by its message); the tests that build a consumer and `tests/helpers/firstmateHarness.ts`.

**Its test:** `repliedSince.test.ts`, with the real first mate and its records.
