# H136 — The open cards about a message the host brought

**What:** `mate.request` names in `cards` the open cards the captain sees that are about the message. The record ties them, never a title or a time alone: a card the first mate showed for it (`deliveryFacts` of the message, saved as the card went up), a card of the work it is about, a card that came of a report of that work, a card that came of the captain's choice on one of these (the origin saved with the card's own record), and the notice that the message has no answer. An id that a closed card had before counts from when the present card went up.

Two ties are as wide as the first mate's own words. A card for which it names no message in a turn that read several counts for each of them, as it does in the check for a missing answer. A card it puts up later, after neither a choice nor a report nor the message itself, is tied to nothing.

**Why:** in Crew the captain sees above all groups where each request stands. One that asks the captain something has often no task yet, and would read as done.

**Infinitary's files it changes:** none. Of `H132`: `crewHost/passed.ts` and its test.

**Its test:** `src/crewHost/passed.test.ts`; Crew's `src/backend/firstMate/desk.test.ts`; and the round trip `passed-on`.
