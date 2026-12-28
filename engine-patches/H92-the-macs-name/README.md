# H92 — The Mac's name stays on the Mac

**What:** a host may give its own word for the computer (`HostAppInfo.computerName`), which `ownComputerName` takes in place of the name the person gave the Mac. Crew's host gives "This Mac". The name itself is read only for the two places that look for it to take it out: a report to the makers and a card shared as a link.

**Why:** Infinitary tells the first mate its computers by name, and every crewmate which computer its source runs on. Both go to Claude, where "Nora's MacBook" says whose Mac it is and helps nobody: Crew has one computer.

**Infinitary's files it changes:** `host.ts`, `services.ts`, `index.ts` and `devices/computerName.ts` with its test, in `src/core/`. Crew's host (`src/crewHost/host.ts`, H50) gives the word.

**Its tests:** `src/core/devices/computerName.test.ts`, `src/crewHost/crewHost.test.ts`, and each script of the round trip, where the Mac has a made-up name and no request to Claude may hold it.
