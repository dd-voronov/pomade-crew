# H99 — What the first mate said to an answer on a card

**What:** when the captain's answer on a card begins a turn of the first mate's, the line of that turn is kept with the button's words (`answerLine.ts`; a setting of the record, so it outlives a restart). It is made as a message's reply line is: the closing words, else what took effect. One is kept, the last. It goes as soon as the captain's newest message has its reply, so whoever finds one has the first mate's last word. A turn that also read the newest message writes that message's line and no other. A turn that failed, or one that began with a choice the app made itself, writes none. `sessions.mate.answered` gives it to Crew.

**Why:** Infinitary keeps a line beside each message and nothing for an answer. So the line above the message box went on saying "none saved yet" after the captain had them saved on a card.

**Infinitary's files it changes:** `firstmateAgent.ts`, `firstmateLane.ts` and `firstmateTurn.ts` in `src/core/orchestrator/`, with `answerLine.ts` new beside them, and `src/core/storage/settingsStore.ts`. In Crew's own files, `src/crewHost/agentSessions.ts` (H80) and `entry.ts` (H50).

**Its test:** `src/crewHost/answerLine.test.ts`, and the round trip `general`.
