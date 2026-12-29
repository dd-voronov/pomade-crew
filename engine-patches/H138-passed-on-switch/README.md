# H138 — The way back for passed-on messages comes and goes with the host's switch

**What:** `HostCapabilities.passedRequests` may say by `isServed` whether a message of the host's can come or go back now. While it says no, the first mate has no `send_back_request`. When the answer changes, the next turn begins with the session opened again from its saved id, with the tool or without it, as it is when a group gets its first specialist or loses its last (`H130`). Without `isServed` the tool is there always.

**Why:** the captain switches the workspace's First Mate on and off while the crew works, and a group leader that was started before must be able to send a message back.

**Infinitary's files it changes:** in `src/core/orchestrator/`: `firstmateSeat.ts` and `firstmateTools.ts`. Of `H132`: `orchestrator/passedRequests.ts`.

**Its test:** a case of `src/core/orchestrator/passedRequests.test.ts`; Crew's `src/backend/firstMate/mate.test.ts`.
