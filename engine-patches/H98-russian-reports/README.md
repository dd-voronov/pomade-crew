# H98 — A report may join Latin and Cyrillic in one word

**What:** a crewmate's report is accepted when a word of it joins Latin and Cyrillic, in either order: "API-ключ", "PRы". Infinitary sets such a report aside with "it mixes writing systems inside one word". A word of three writing systems is still refused, and so is one of any two but Latin with Cyrillic, Greek or CJK. A Latin word with a look-alike Cyrillic letter in it is accepted too.

**Why:** ordinary Russian joins a Latin name and a Russian word, so most Russian reports about code were refused.

**Infinitary's files it changes:** `src/core/orchestrator/reportPlausibility.ts`. The crew in Pomade's terminals reads a ported copy of the same file, with the same change in `src/process/exceptions/report-plausibility.json`.

**Its test:** `src/core/orchestrator/reportPlausibility.test.ts`, whose example of a refused word joins Latin and Thai.
