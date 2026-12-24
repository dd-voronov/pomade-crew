# H91 — Claude Code's filler is nobody's words

**What:** the session reader leaves out the assistant message whose model is `<synthetic>` and whose text is exactly "No response requested.". So it is on no card as a crewmate's last words, on no session page, and in nothing handed on. Every other `<synthetic>` message stays, and so does the sentence when a model wrote it.

**Why:** Claude Code puts that message where a cut turn had no answer, when the session is resumed. It hid what the crewmate had said last. Its other `<synthetic>` messages are real failures.

**Infinitary's files it changes:** `src/core/storage/sessionReader.ts`.

**Its test:** `src/core/storage/sessionReader.test.ts`.
