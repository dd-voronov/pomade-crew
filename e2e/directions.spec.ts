// Standing directions end to end: the Group Leader's command, the files, the Owner's review, and what a crewmate is given.

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { expect, test as base } from "@playwright/test";

import { AS_CREW, createCrewWorld, type CrewWorld } from "./support/crew";
import { mateIn } from "./support/mate";

const GROUP = { id: "g-quiz", name: "Quiz" };

const test = base.extend<{ crew: CrewWorld }>({
  crew: async ({}, use) => {
    const crew = await createCrewWorld({ group: GROUP });
    try {
      await crew.startBackend();
      await use(crew);
    } finally {
      await crew.dispose();
    }
  },
});

type Line = { id: string; text: string; isNew: boolean };
const linesOf = async ({ fake }: CrewWorld): Promise<Line[]> => ((await fake.callApi("directions.list", { groupId: GROUP.id }, AS_CREW)) as { lines: Line[] }).lines;

test("a line of the Group Leader's own is new and reaches the crewmate; once dismissed it is gone from the file and from the next turn", async ({ crew }) => {
  const file = join(crew.workspace, "Apps/pomade-crew/groups", GROUP.id, "DIRECTIONS.md");
  const add = (text: string): string[] => ["direction", "add", "--scope", "group", "--text", text, "--why", "One was wrong."];
  const added = await crew.crew(add("Check each price twice."));
  expect(added).toMatchObject({ exitCode: 0, stdout: expect.stringContaining("without a citation: it is not heard from the captain") });
  expect(await readFile(file, "utf8")).toContain("\n- Check each price twice. [new; suggested by the first mate: One was wrong.]\n");

  const mate = await mateIn(crew);
  const brief = await readFile(join(crew.tasks, "project-quizlab", (await mate.task()).key + "-" + (await mate.task()).id, "brief.md"), "utf8");
  expect(brief).toContain('"origin":"firstmate","authority":"guidance","heard":false,"text":"Check each price twice."');

  // A source that does not hold saves nothing, and the crewmate's own command has no such verb.
  expect(await crew.crew([...add("Merge at once."), "--from", "card-nowhere"])).toMatchObject({ exitCode: 1, stdout: expect.stringContaining('There is no card \\"card-nowhere\\"') });
  expect((await crew.task(add("Merge at once."), mate.tabId)).exitCode).not.toBe(0);
  expect((await crew.crew(add("Merge at once."), { POMADE_TAB_ID: mate.tabId })).stdout).toContain("Standing directions are the first mate's");

  // The Owner writes one by hand, and turns the Group Leader's down.
  await writeFile(file, `${await readFile(file, "utf8")}* Ask before a dependency.\n`);
  const lines = await linesOf(crew);
  expect(lines.map(({ text, isNew }) => [text, isNew])).toEqual([["Check each price twice.", true], ["Ask before a dependency.", false]]);
  mate.rest();
  expect(await crew.fake.callApi("directions.dismiss", { groupId: GROUP.id, id: lines[0]?.id ?? "" }, AS_CREW)).toEqual({ status: "done" });
  expect(await readFile(file, "utf8")).not.toContain("Check each price");
  expect(crew.fake.sentAgentTexts).toEqual([]);

  expect(await crew.crew(["send", (await mate.task()).key, "Go on."])).toMatchObject({ exitCode: 0 });
  const [sent, ...more] = crew.fake.sentAgentTexts.map(({ text }) => text);
  expect(more).toEqual([]);
  expect(sent).toContain('"text":"Ask before a dependency."');
  // The crewmate had it from its brief: it is told that it ended, and the list has it no more.
  expect(sent).toContain('- taken back: "Check each price twice."');
  expect(sent).not.toContain('"text":"Check each price');

  expect(await crew.crew(add("Check each price twice"))).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("The captain dismissed this direction before") });
  const listed = (await crew.crew(["direction", "list"])).stdout;
  expect(listed).toMatch(/never_suggest_again.*\n\s+dismissed,Check each price twice\./);
});
