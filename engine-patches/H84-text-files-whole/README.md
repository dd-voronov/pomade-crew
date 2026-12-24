# H84 — The first mate reads a text file whole

**What:** a text file of up to 24,000 characters that the captain sends the first mate stands whole in the message, with a line that says a crewmate started from it gets the file too. A longer one is cut at that length, with the hint Infinitary gives. A crewmate's copy and the files on a card keep the preview of 2,000 characters.

**Why:** the first mate can open no attached file. Handed a text to make directions from, it would read the first page of it. The host can't put the text into the message itself: it would count as words the captain typed, and so as their approval.

**Infinitary's files it changes:** `src/core/overflow.ts`, `src/core/composerTurn.ts`, `src/core/dispatcher.ts`.

**Its test:** `src/core/composerTurn.test.ts`, which is Crew's own.
