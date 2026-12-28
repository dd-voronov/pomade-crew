# H98 — Answers on a card reach the first mate also when the press ends the work

**What:** two presses that told nobody what the captain had answered in the card's body, when nothing was written in its field.

- **Merge:** the first mate hears the whole choice at once, as it does when words come with it (`tellFirstmate` in `cardActions.ts`).
- **A note's own button, Done or Got it:** the answers go with the words as a reply, and alone when there are no words (`notePress`): with Done to the first mate, with Got it to the note's author.

An answer is an option picked, the recommended one too, or anything changed (`answeredAny` in `cardAnswers.ts`). A question skipped or left open is none, and a press with none tells nobody, as before. Discard needs nothing: its own news wakes the first mate, and that turn's context lists the choice with its answers.

**Why:** Infinitary wakes nobody for a merge with answers alone. The first mate's next turn lists the choice, if it comes within six hours; after that it is never told. The button of a note drops the answers altogether: Infinitary's window sends none with it, and Crew's does.

**Infinitary's files it changes:** `src/shared/cardAnswers.ts`; `cardActions.ts` and `cardSubmissionValue.ts` in `src/core/orchestrator/`.

**Its test:** `src/crewHost/closingAnswers.test.ts`.
