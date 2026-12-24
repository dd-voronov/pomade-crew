# H72 — The first mate keeps its model until the account's list is read

**What:** after a start the core goes by the list of models it was shipped with, until the account's own list is read, which can take minutes. In that time a family's name, such as `sonnet`, stands for the model the first mate is on, also when the shipped list does not know it. Another row in the settings is still taken at once, and once the list is read it decides alone.

**Why:** a new model of a family is served before the shipped list names it. The first mate would go to the older one at each start and back again soon after, and each change sends its whole conversation anew, past the cache.

**Infinitary's files it changes:** none; `src/crewHost/models.ts` is Crew's own.

**Its test:** `src/crewHost/models.test.ts`.
