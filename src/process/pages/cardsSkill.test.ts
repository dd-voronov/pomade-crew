// The skill for ordinary agents is what the code builds: `npm run process:pages` writes it
// (CREW_WRITE_PAGES=1), and a file that differs fails. Its example is a card the kit's checks take.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createCard, type EmitCardParams } from "pomade-kit/cards";
import { splitFrontmatter, validateYaml } from "pomade-kit/frontmatter";
import { describe, expect, it } from "vitest";

import manifest from "../../../app/manifest.json" with { type: "json" };
import { CARD_AUTHORING, cardReply, crewmateEmitCardDescription } from "../ported/core/prompts/cardContract.ts";
import { buttonRefusal } from "../../cards/buttonRefusal.ts";
import { namingTheCommand } from "../../cards/cardCall.ts";
import { CARDS_SKILL_PATH, cardsSkill } from "./cardsSkill.ts";

const file = join(fileURLToPath(new URL("../../..", import.meta.url)), CARDS_SKILL_PATH);
const { text } = cardsSkill();

if (process.env.CREW_WRITE_PAGES === "1") {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** The text of the first code block in `language`. */
function example(language: string): string {
  const block = new RegExp(`\`\`\`${language}\\n([\\s\\S]*?)\\n\`\`\``).exec(text)?.[1];
  if (block === undefined) throw new Error(`the skill has no ${language} example`);
  return block;
}

function create(params: Partial<EmitCardParams>): ReturnType<typeof createCard> {
  return createCard({
    params: { title: "Pick the oven for the bakery", body: example("html"), ...params },
    writer: { role: "crewmate", session: "s-1", scope: "bakery" },
    owner: { kind: "project", id: "bakery" },
    now: 1_800_000_000_000,
    newId: "a1",
    tools: "commands",
  });
}

describe("the skill on cards", () => {
  it("is what the code builds (run npm run process:pages)", () => {
    expect(readFileSync(file, "utf8")).toBe(text);
  });

  it("is declared in the manifest under its own name", () => {
    expect(manifest.skills).toEqual([dirname(CARDS_SKILL_PATH).replace(/^app\//, "")]);
    expect(validateYaml(splitFrontmatter(text).frontmatter.replace(/^---$/gm, ""))).toBeNull();
    expect(text.startsWith(`---\nname: ${basename(dirname(CARDS_SKILL_PATH))}\ndescription: `)).toBe(true);
  });

  it("carries the contract whole, naming the command an agent can run", () => {
    for (const rules of [CARD_AUTHORING, cardReply("commands"), crewmateEmitCardDescription("commands")]) {
      expect(text).toContain(namingTheCommand(rules));
    }
    expect(text).toContain("For changes, pomade-crew-card emit with SAME id");
    expect(text).not.toContain("crew-card-axi emit");
    expect(namingTheCommand("crew-card-axi emit, crew-card-axi close")).toBe("pomade-crew-card emit, crew-card-axi close");
  });

  it("says of the contract's promises which ones Crew does not keep", () => {
    const own = text.slice(text.indexOf("## Reading the rules below"), text.indexOf("## The rules: how to call"));
    const rules = text.slice(text.indexOf("## The rules: how to call"));
    // Each is in the rules an agent reads below, so Crew's own part has to speak of it.
    for (const promise of ["crew-card-axi close", "at your next report", "data-inf-draft", "data-inf-action", "data-inf-copy", "data-inf-tradeoff", "inf.stage", "<script>"]) {
      expect(rules, promise).toContain(promise);
      expect(own, promise).toContain(promise);
    }
    for (const kind of ["close", "event", "word"] as const) {
      expect(own).toContain(`\`${kind}\``);
      expect(buttonRefusal([{ id: "later", label: "Later", until: { kind } }]), kind).toContain("Card refused");
    }
    for (const kind of ["open", "request_write"]) expect(own).toContain(`\`${kind}\``);
    expect(buttonRefusal([{ id: "later", label: "Later", until: { kind: "date", at: "2027-01-15T09:00:00Z" } }])).toBeUndefined();
  });

  it("shows a decision and a note the checks take", () => {
    const actions = JSON.parse(example("json")) as NonNullable<EmitCardParams["actions"]>;
    expect(create({ id: "oven-choice", asking: true, actions })).toMatchObject({ ok: true, saved: { card: { id: "card-bakery-oven-choice" } } });
    expect(create({ title: "The oven is ordered", body: "<p>The steam oven arrives on Friday.</p>" })).toMatchObject({ ok: true });
    expect(create({ actions: actions.slice(0, 1) })).toMatchObject({ ok: false });
  });
});
