# H88 — One card for the messages a first mate may have missed

**What:** a message that had no answer after its one retry goes onto the notice that is open, and opens one only when none is. With one message the card is as Infinitary draws it. With several it lists them by their first words and time, oldest first, each with a tick (`noticeOf` in `answerDelivery.ts`). One press settles all: Ask again sends the ticked ones, one after the other, and leaves the rest; Leave it leaves all. With nothing ticked, or on an older offer of the card, a press is refused. A message that is answered or taken back leaves the card, which is drawn again without it; the last one takes it down.

The card itself says which messages it holds: its Ask again names them. It is drawn first and the message marked after it, so a message that a stop cut off in between is judged again at the next start and finds its place. The press keeps in its own write which messages are still owed (`askAgainOwed`), and each is settled in the write that opens its new message; what is owed at a start goes back onto the notice. Open notices of one message each become one at a start.

**Why:** each missed message had a card of its own with the same title, and they piled up.

**Infinitary's files it changes:** in `src/core/orchestrator/`: `answerDelivery.ts`, `answerDeliveryCheck.ts`, `askEnding.ts` (which messages are on a notice), `cardActions.ts`, `hostOps.ts`, `firstmateAgent.ts` and `crewSupervisorOptions.ts` (Ask again takes several); `src/core/tasks/taskCapture.ts` and `src/core/storage/askStore.ts` (when a message came onto the notice, and what is owed). The new words are English, in the code.

**Its tests:** `answerNotice.test.ts`, the press in `firstmateAgent.delivery.test.ts`, `hostOps.test.ts`.
