import { mkdirSync, writeFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { CLAUDE_PROJECT_SKILLS_DIR, claudeProjectResources } from "../claude/claudeProjectResources";
import { nameHostResources } from "./hostResources";
import { projectInstructions, projectSkillFolders } from "./projectResources";

const skill = (root: string, name: string) => {
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, name, "SKILL.md"), `---\nname: ${name}\ndescription: made up\n---\n`);
};

describe("what the host gives a coding session to read", () => {
  afterEach(() => nameHostResources(undefined));

  it("stands in place of the working copy's own file, and is asked at each attach", () => {
    const cwd = scratchDir("crew-host-resources-");
    writeFileSync(join(cwd, "AGENTS.md"), "the copy's own");
    expect(projectInstructions(cwd)?.content).toBe("the copy's own");
    let words = "first";
    nameHostResources({ instructions: (path) => ({ path, content: words }), skillRoots: [] });
    expect(projectInstructions(cwd)).toEqual({ path: cwd, content: "first" });
    words = "second";
    expect(projectInstructions(cwd)?.content).toBe("second");
    nameHostResources({ instructions: () => undefined, skillRoots: [] });
    expect(projectInstructions(cwd)).toBeUndefined();
  });

  it("is asked for by the role that reads it", () => {
    const cwd = scratchDir("crew-host-resources-");
    nameHostResources({ instructions: (path, role) => ({ path, content: role }), skillRoots: [] });
    expect(projectInstructions(cwd)?.content).toBe("crewmate");
    expect(projectInstructions(cwd, "team-lead")?.content).toBe("team-lead");
    // A specialist's come with its own.
    expect(projectInstructions(cwd, "specialist")).toBeUndefined();
  });

  it("brings the host's skills to a Claude session, ahead of the working copy's", async () => {
    const cwd = scratchDir("crew-host-resources-");
    const own = join(scratchDir("crew-host-skills-"), "skills");
    skill(own, "shared");
    skill(own, "extra");
    skill(join(cwd, ".claude", "skills"), "shared");
    skill(join(cwd, ".claude", "skills"), "local");
    nameHostResources({ instructions: () => undefined, skillRoots: [own] });
    expect(projectSkillFolders({ cwd })).toEqual([
      { name: "extra", dir: join(own, "extra") },
      { name: "shared", dir: join(own, "shared") },
      { name: "local", dir: join(cwd, ".claude", "skills", "local") },
    ]);
    expect(projectSkillFolders({ cwd, noRepositorySkills: true }).map(({ name }) => name)).toEqual([
      "extra",
      "shared",
    ]);
    const staged = scratchDir("crew-host-staged-");
    await claudeProjectResources({ cwd }, undefined, staged, () => {});
    const listed = await readdir(join(staged, CLAUDE_PROJECT_SKILLS_DIR, "skills"));
    expect(listed.sort()).toEqual(["extra", "local", "shared"]);
  });
});
