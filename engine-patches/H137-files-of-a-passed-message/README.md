# H137 — The files of a message the host brings

**What:** a message the host brings the first mate (`EngineSessions.mate.take`) may have the captain's pictures, texts and other files with it, in the forms of a typed message (`inf:converse`). They go the same way: the first mate sees the pictures and reads up to four texts in the message, the engine keeps copies of its own, and a crewmate started from the message gets them all. A message whose id is there already is not taken again, and neither are its files.

**Why:** in Crew the captain sends files to the workspace's First Mate, above the groups' first mates, and the right group must get them as if the captain had attached them there.

**Infinitary's files it changes:** none. Of `H132`: `crewHost/passed.ts` and its test.

**Its test:** `src/crewHost/passed.test.ts`; Crew's `src/backend/firstMate/files.test.ts`; and the round trip `passed-on`.
