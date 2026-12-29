# pomade-crew

Crew is the Pomade app that runs work hands-off. You ask a Group Leader; team leads and crewmates do the
work, with the process held by code: briefs, worktrees, cards, and checks before anything reaches you.

It is one piece of the Pomade family. The platform and its rules live in the sibling repo `Pomade`
(`docs/PLATFORM.md`); the shared library is `pomade-kit`. How Crew is built: `docs/ARCHITECTURE.md`.

The crew works in Crew's own sessions or in Pomade's terminals. In its own sessions a First Mate above all groups passes your words
to the right Group Leader, and team leads, specialists and programs take the large work
([user guide](docs/user-guide/index.md)). The commands `pomade-crew` and `pomade-crew-task` below are for Pomade's terminals.

**State:** an agent in a Pomade terminal can put up a card, and show, list and search cards
(`pomade-crew-card`, below). Crew's side panel lists the project's cards, and in its tab you answer one; Crew
types the answer into the agent's session. A skill that teaches an agent to write cards comes with Crew
([user guide](docs/user-guide/index.md)). Crew holds the text Infinitary tells its agents, ported unchanged but
for Crew's names. An agent can start a crewmate, which works on one task in a git worktree of its own
(`pomade-crew`, below) and reports back to the session that started it; you merge its work with a press on its
card. What each agent is told, and what of that process Crew holds:
[`docs/process/`](docs/process/index.md).

## Cards from a terminal

In any terminal of Pomade, with Crew installed:

```sh
pomade-crew-card emit --id flour --title "Buy flour?" --body-file question.html --actions-json @actions.json
pomade-crew-card show card-1cff6f22-flour   # the card, its state and its answer
pomade-crew-card list --state open          # this project's cards; --all for every project's
pomade-crew-card search flour
pomade-crew-card reply --card-id flour --text "One bag is left."
pomade-crew-card close --card-id flour --reason "The flour came."
pomade-crew-card emit --help                # every flag
```

The cards are files in `<workspace>/Apps/pomade-crew/cards/`. More: [cards](docs/modules/cards.md).

## Crewmates from a terminal

In a terminal of Pomade in a project that is a git repository, with Crew installed:

```sh
pomade-crew start --title "Add a timer" --goal "A question closes after 30 seconds." --user-words "Give them a clock!"
pomade-crew start --title "Sort the answers" --goal "Each question shows its answers in a new order." --intelligence high
pomade-crew list                # this project's tasks and what each crewmate does now; --all for every project's
pomade-crew show QUIZ-1         # one task: what was asked, its worktree, its history
pomade-crew send QUIZ-1 "Use 20 seconds."
pomade-crew pause QUIZ-1        # it finishes its step and waits
pomade-crew continue QUIZ-1     # send it on; --all: every one cut off when Pomade quit
pomade-crew stop QUIZ-1         # end its idle crewmate; the task and its branch stay
pomade-crew create --title "Store the scores" --goal "A score is kept after the quiz."   # file it, start nothing
pomade-crew link --from QUIZ-2 --to QUIZ-1 --type blocks                               # QUIZ-1 waits on QUIZ-2
pomade-crew update --task QUIZ-2 --start-now                                           # start a filed task
pomade-crew settle --task-id QUIZ-2 --mode discard --closing-sentence "It is not wanted."   # close it
pomade-crew start --help        # every flag
```

In its own terminal a crewmate has `pomade-crew-task`:

```sh
pomade-crew-task progress "The timer counts; its tests are next."
pomade-crew-task report --text-file report.md --finished
pomade-crew-task followup --title "Mute the tick" --goal "The tick is quiet." --why "It is loud."
pomade-crew-task tasks --key QUIZ-1
```

When its turn ends, its report is typed into the session that started it, unless it asks nothing of that session,
such as one that only waits for your answer to a card. The crewmate shows its finished work on a merge card: on
**Merge** Crew ends it, puts the version the card shows on main as one commit, and removes the branch and the
worktree. If that fails, main stays as it was and the crewmate comes back with the reason. Copies of private files,
from the project's `private/`, the workspace's `Knowledge/` and Crew's own folder, are taken out of the branch
before the card goes up; the card names them, and you can put one back.

A project can deliver through pull requests on GitHub instead, with `{ "delivery": "direct-pr" }` in its
`.crew/settings.json`, or for one task with `pomade-crew start --delivery direct-pr`. The card then comes up with a
pull request, and **Merge the pull request** waits for its checks and merges it on GitHub. This needs a GitHub remote
and `gh`, signed in with `gh auth login`. When the local main is behind GitHub's, the start is refused until you say
whether to pull: `--main pull` or `--main as-is`.

How hard the work is, `--intelligence low`, `medium`, `high` or `premium`, chooses the crewmate's model and effort. When
that model is used up, another level's is taken and the answer says so. This needs the Agents app; without it the
crewmate starts and the limits are not checked.

A crewmate runs in a background tab with Full autonomy, which the agent's profile must have on. It needs
Pomade's `pomade-git` with the operations `worktree`, `merge` and `remove`. The tasks are files in
`<workspace>/Apps/pomade-crew/tasks/`; the project's settings are in its `.crew/settings.json`. More:
[tasks](docs/modules/tasks.md).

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
npm run test:e2e  # builds dist/ and runs its frames, backend and commands against pomade-kit's fake host
npm run gate      # all four; the engine's tests are not in it
npm run process:pages  # write the generated pages of docs/process/ and the skill of app/skills/ after a change to the ported process
```

The engine, Infinitary's core in `engine/`, has commands of its own. It is made by a script and changed through patches
([the engine](docs/ARCHITECTURE.md#the-engine)):

```sh
npm run engine:take                      # make engine/ from Infinitary's files, the word map and engine-patches/
npm run engine:check                     # fails when engine/ is anything else
npm run engine:patch -- H14-directions   # write what you edited in engine/ into that patch
npm run engine:refit -- H14-directions   # a patch that no longer applies: lay it over the others, to settle by hand
npm run engine:typecheck
npm run engine:test -- src/core/tasks/   # its tests, by folder or file
npm run engine:suite                     # all its tests, a part at a time; started again, it goes on where it stopped
npm run engine:suite -- --sum            # the numbers so far, and each failure
npm run engine:suite -- --untouched      # the failed files once more, on Infinitary's own files
npm run engine:build                     # dist/engine/ alone; npm run build includes it
npm run engine:roundtrip                 # after a build: three groups from words to a push and a merge, with a stand-in for the API;
                                         # then an engine left alone for eight days (`-- trip`, `-- alone` for one of the two)
```

`engine:take`, `engine:check`, `engine:patch` and `engine:refit` read a checkout of Infinitary beside this repo, or the one
`--repo` names. The type check, the tests, the build and the round trip wait for each other and need no more than 12 GB of swap in use.

The e2e serves on two ports from `CREW_E2E_PORT_BASE` (4347 by default); give a second checkout another base.

## License

MIT. Code taken from other projects keeps its own notice.
