# H87 — Times in the hours the Mac shows

**What:** a host may say whether the computer shows 12 or 24 hours (`hourCycle`, handed over in `src/crewHost/entry.ts`). Every time of day the engine writes for a person then has that form: `src/shared/i18n/format.ts` adds it to each format that has a time, and the two texts with a form of their own, an allowance's return (`quota.ts`) and a model's reset (`modelWhy.ts`), take it from there. A format that is kept (`core/tasks/queueWait.ts`) is made again when they change. It is asked at each time, so a change of the Mac's setting needs no restart. A host that says nothing has Infinitary's forms.

**Why:** Node goes by the language alone and misses the Mac's region and its switch "24-hour time", so a card could say 3:11 PM on a Mac that shows 15:11.

**Infinitary's files it changes:** `i18n/format.ts`, `quota.ts` and `modelWhy.ts` in `src/shared/`, `src/core/tasks/queueWait.ts` with its test. Crew's entry (`src/crewHost/entry.ts`, H50) hands it over.

**Its tests:** `src/shared/i18n/hourCycle.test.ts`, and in `queueWait.test.ts` the start of a wait.
