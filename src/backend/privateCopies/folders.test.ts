import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { expect, it } from "vitest";

import { tempFolder } from "../tasks.fixture.ts";
import { privateFoldersOf } from "./folders.ts";
import { originalsOf } from "./originals.ts";

it("compares with the project's private files, the Knowledge folder and Crew's files, but this task's own pictures and crewmates' instructions", async () => {
  const workspace = tempFolder();
  const compared = [
    "Apps/pomade-crew/cards/project-quizlab/card-0000000a-merge.card.json",
    "Apps/pomade-crew/cards/project-quizlab/card-0000000b-merge/a1.png",
    "Apps/pomade-crew/own-sessions/cards/project-quizlab/card-0000000b-merge/a1.png",
    "Apps/pomade-crew/own-sessions/tasks/project-quizlab/QUIZ-1-0000000a/brief.md",
    "Apps/pomade-crew/tasks/project-quizlab/QUIZ-1-0000000a/brief.md",
    "Apps/pomade-crew/tasks/project-quizlab/QUIZ-2-0000000b/brief.md",
    "Knowledge/notes/crewmate.md",
    "Projects/quizlab/private/plan.md",
  ];
  const others = [
    "Apps/pomade-crew/cards/project-quizlab/card-0000000a-merge/b2.png",
    "Apps/pomade-crew/tasks/project-quizlab/QUIZ-1-0000000a/crewmate.md",
    "Apps/pomade-crew/tasks/project-quizlab/QUIZ-2-0000000b/crewmate.md",
    "Apps/pomade-crew/own-sessions/cards/project-quizlab/card-0000000a-merge/b2.png",
    "Projects/quizlab/README.md",
    "Projects/bakery/private/prices.md",
  ];
  for (const path of [...compared, ...others]) {
    mkdirSync(dirname(join(workspace, path)), { recursive: true });
    writeFileSync(join(workspace, path), "words");
  }
  const originals = await originalsOf(privateFoldersOf(workspace, { id: "0000000a", repoDir: "Projects/quizlab" }));
  expect(originals.map(({ path }) => relative(workspace, path))).toEqual(compared);
});
