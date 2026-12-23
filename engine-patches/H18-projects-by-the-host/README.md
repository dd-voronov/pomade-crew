# H18 — Projects the host keeps

**What:** a host may keep the list of projects itself (`projects` in the host seam, `src/core/workspace/hostProjects.ts`). The first mate's setup card then asks for a folder of the host's: the host looks at it and gives the card its words on the folder and on git, a folder that is not there may be named, and a clone or a bare name is refused in the host's words. The captain's press has the host make the project; the card's settings are applied to it here. The host keeps a press until the first mate was told what came of it, and the core takes up at its start those a stop cut short. The first mate's own removal, new name or new path of a project is refused with the host's words, which also stand in the list of app actions. A host that gives nothing has Infinitary's behaviour.

**Why:** a project is Pomade's: it stands in a group there, by Pomade's rules on folders and names, for every app. One made only here would be in no group, and one removed here would come back at the next look. The host adds and takes away projects through the requests Settings has, so the list needs no other door.

**Infinitary's files it changes:** in `src/core/`: `host.ts`, `services.ts`, `orchestrator/firstmateTools.ts`, `pi/appTools.ts`, `runbooks/homeRunbooks.ts`, `workspace/projectSetups.ts`, `workspace/repoRegistry.ts`; in `src/shared/`: `projectSetup.ts`, `repos.ts` (the fields `git` and `isNew` of a folder that is added). New: `src/core/workspace/hostProjects.ts`. Crew's answers come in through `H50`.

**Its test:** `src/core/workspace/hostProjects.test.ts`, and the round trip (`npm run engine:roundtrip -- trip`), where a first mate asks for a project and a press makes it.
