# H145 — The summary test's reads stay off the limit's edge

**What:** in the test of when a crewmate's conversation is summed up, each read takes 590 lines, not 600.

**Why:** Pi counts a read without its JSON, some 150 tokens low, so a request may pass 300,000 by a few tokens before the summary. With Crew's instructions for a crewmate one request came to 300,015 and failed the test, though the summary came right after it. At 590 lines the nearest request is over 4,000 tokens away.

**Infinitary's files it changes:** `src/core/orchestrator/crewSession.test.ts`.

**Its test:** the file itself.
