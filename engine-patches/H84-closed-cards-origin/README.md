# H84 — A card that is off the stage says where its work came from

**What:** `cards.whole` (patch `H60`) gives a closed card with `asked`, what the captain asked for or did that its work came from. `CardService.askedAbout` can be called from outside its class for it.

**Why:** the core adds `asked` to the cards on the stage as it shows them and keeps it with none. Crew's line under a card's title stays when the card is answered.

**Infinitary's files it changes:** `src/core/orchestrator/cardService.ts`.

**Its test:** `src/crewHost/closedCards.test.ts`.
