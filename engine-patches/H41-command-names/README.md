# H41 — What the word map can't do to the commands' names

**What:** the task commands are known by `pomade-crew-<tool>`; a name in Firstmate 3000's form (`fm-<tool>-axi`) still leads to its command.

**Why:** Infinitary tells its commands by their form, `infinitary-<tool>-axi`, in a regular expression and by cutting the name up. The word map renames the names themselves; these three lines work on the form.

**Infinitary's files it changes:** `src/core/axi/names.ts`, `src/core/axi/appToolWords.ts`.

**Its test:** Infinitary's own in `src/core/axi/`.
