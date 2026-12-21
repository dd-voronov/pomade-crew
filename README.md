# pomade-crew

Crew is the Pomade app that runs work hands-off. You ask a first mate; team leads and crewmates do the
work, with the process held by code: briefs, worktrees, cards, and checks before anything reaches you.

It is one piece of the Pomade family. The platform and its rules live in the sibling repo `Pomade`
(`docs/PLATFORM.md`); the shared library is `pomade-kit`. How Crew is built: `docs/ARCHITECTURE.md`.

**State:** an empty app. It opens as a tab in Pomade and connects to it. Crew holds the text Infinitary
tells its agents, ported unchanged but for Crew's names; no agent runs yet. What each agent is told, and
what of that process Crew holds: [`docs/process/`](docs/process/index.md).

## Develop

```sh
npm install
npm run build     # the app folder, dist/
npm run dev       # the UI alone, on http://localhost:5283
```

To see it in a Pomade you run: `pomade apps link <this repo>/dist` (`pomade apps unlink pomade-crew` undoes it).

## Test

```sh
npm run lint
npm run typecheck
npm run test:unit
npm run test:e2e  # builds dist/ and opens it in pomade-kit's fake host
npm run gate      # all four
npm run process:pages  # write the generated pages of docs/process/ after a change to the ported process
```

The e2e serves on two ports from `CREW_E2E_PORT_BASE` (4337 by default); give a second checkout another base.

## License

MIT. Code taken from other projects keeps its own notice.
