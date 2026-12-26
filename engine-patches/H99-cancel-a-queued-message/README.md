# H99 — A message the first mate has not heard is seen waiting, and can be cancelled

**What:** two things for an owner's message to the first mate whose turn has not ended.

- `unendedMessages` tells each one, whether it still waits, and whether it can be cancelled. The first mate's session for Crew (`mate.read` of `H80`) gives those its transcript does not hold after its own lines; `mate.waiting` gives those that wait.
- `cancelMessage` cancels one that no turn has read or begun with: any of them, however long it has waited. A steer is taken out of Claude Code's own queue (`cancel_async_message`), one on the inbox lane is withdrawn, and one still being handed over is dropped. Its record is deleted, and with it its check for a lasting correction and each check that quotes it. A message that was read stays as it is, and the answer says so. One typed under a card stands on that card and is not cancelled.

**Why:** a second message sent while the first mate is at work waits in Claude Code's queue, where the session's transcript does not show it. Infinitary's take back is for the newest message of the last minute only. It also stops a turn that has the words, tells the first mate of it, and files the message as a question.

**Infinitary's files it changes:** in `src/core/orchestrator/`: `takeBack.ts`, `firstmateAgent.ts`; `src/core/session/session.ts` and `src/core/claude/claudeRollingSession.ts` (`withdrawSteer`), `src/core/placed/sessionCrossing.ts`; `src/core/storage/askStore.ts` and `src/core/tasks/taskCapture.ts` (`forget`); in `src/core/decisions/`: `correctionConsumer.ts`, `startCorrections.ts`; `src/shared/crewTranscript.ts` (`cancels` on a line); `tests/helpers/firstmateHarness.ts` and the tests of the session and the consumer. Crew's own files in `src/crewHost/` too.

**Its test:** `firstmateAgent.cancel.test.ts`, with the real first mate and its records; the cases of `withdrawSteer` in `claudeRollingSession.test.ts`; `src/crewHost/agentSessions.test.ts`.
