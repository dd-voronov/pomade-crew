# H41 — What the word map can't do to the commands' names

**What:** the task commands are known by `pomade-crew-<tool>`; a name in Firstmate 3000's form (`fm-<tool>-axi`) still leads to its command. Another program than Claude Code names the app's tools after the tool server's own name.

**Why:** Infinitary tells its commands by their form, `infinitary-<tool>-axi`, in a regular expression and by cutting the name up. The word map renames the names themselves; these lines work on the form. Two tests name the place of a quote in a line that starts with a command, which a shorter name moves. `acpReading.ts` looks for the server's name in any case and place, which for `crew` would find too much: it asks for the name with a mark after it.

**Infinitary's files it changes:** `src/core/axi/names.ts`, `src/core/axi/appToolWords.ts`, `src/core/antigravity/acpReading.ts`, `src/core/axi/seatCommands.test.ts`.

**Its test:** Infinitary's own in `src/core/axi/` and `src/core/antigravity/`.
