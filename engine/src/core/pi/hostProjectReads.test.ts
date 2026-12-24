/**
 * What the first mate reads itself where the host has the list of projects:
 * the files of the projects on it, and nothing beside them.
 */

import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { createProjectReadTools, hostedProjectFolders } from "./projectReadTools";

const MOVED = "The captain moved it to the group Shop.";

function world() {
  const root = scratchDir("crew-host-reads-");
  const project = (id: string, kind = "repo") => {
    const path = join(root, id);
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, "README.md"), `# ${id}\n`);
    return { id: `repo-${id}`, name: id, path, kind };
  };
  const repos = [project("quizlab"), project("bakery"), project("own", "personal")];
  project("notes");
  symlinkSync(join(root, "notes"), join(root, "quizlab/notes"));
  const lookup = hostedProjectFolders(
    { list: () => repos },
    { closed: (path) => (path === join(root, "bakery") ? MOVED : undefined) },
  );
  const [read, search] = createProjectReadTools(lookup);
  return { root, read, search };
}

describe("the first mate's reading, with the host's projects", () => {
  it("opens and searches a project of its own, by name or id", async () => {
    const { read, search } = world();
    expect((await read.run({ project: "QuizLab", path: "README.md" })).text).toContain("# quizlab");
    const found = await search.run({ project: "repo-quizlab", text: "quizlab" });
    expect(found.text).toContain("README.md,1");
  });

  it("opens nothing of a project that left, of the app's own folder, or outside a project", async () => {
    const { root, read, search } = world();
    await expect(read.run({ project: "bakery", path: "README.md" })).rejects.toThrow(MOVED);
    await expect(search.run({ project: "bakery", text: "a" })).rejects.toThrow(MOVED);
    await expect(read.run({ project: "own", path: "README.md" })).rejects.toThrow("No project");
    await expect(read.run({ project: "notes", path: "README.md" })).rejects.toThrow("No project");
    for (const path of ["notes/README.md", "../notes/README.md", join(root, "notes/README.md")])
      await expect(read.run({ project: "quizlab", path })).rejects.toThrow("outside this project");
  });
});
