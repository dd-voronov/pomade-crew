# H48 — The host keeps the pages of the tasks' browsers

**What:** with `HostCapabilities.browserPages` the pages a crewmate opens are the host's. The core hands on each step of the crewmate's command as it came (`navigate`, `inspect`, `act`, `capture`, `close`, `pages`) and reads one fact for each task: which page is open, who has it, what stopped it. A card that asks the captain for help pauses the browser there. The core keeps the command and its rules, the cards, the lines on a task's record and the wakes: the captain gave the page back or let a kept sign-in be used, there is room again, nothing answers. A card's button for a file of the project gives the file's path (`inf:cards:open-page`), and the host shows it. With nothing given, the core opens the pages itself through `browser`, as before.

**Why:** Infinitary drives Electron's pages in its own program, by calls that answer at once. Crew's engine runs in another process than the windows, and Pomade has pages for the agents of its apps, with the limits, the kept sign-ins and the view in which the captain takes over. The cut is one level above Infinitary's `HostTaskBrowser`: what crosses is a crewmate's step, never one move of the pointer. A captain's own steps on a page (watching it, typing, giving it back) are the host's view's, and are refused here.

Whether a kept sign-in failed is known only once the request has paused the browser, so the card's answer says it then.

**Infinitary's files it changes:** `src/core/host.ts`, `src/core/services.ts`, `src/core/dispatcher.ts`, `src/core/browser/homeTaskBrowsers.ts`, `src/core/browser/homeBrowsers.ts`, `src/core/placed/placedBrowsers.ts` (`HomeBrowsers`), `src/core/orchestrator/cardBrowserActions.ts`, `src/core/orchestrator/crewmateCards.ts`, `src/core/orchestrator/crewSupervisorOptions.ts`, `src/shared/channels/cards.ts`. New: `src/core/browser/hostPages.ts`, `src/core/browser/hostPages.test.ts`.

**Its test:** `src/core/browser/hostPages.test.ts`.
