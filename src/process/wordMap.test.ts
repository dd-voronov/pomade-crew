import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { CREW_HOST_NOTE } from "./hostNote.ts";
import { applyWordMap } from "./wordMap.ts";

describe("the word map", () => {
  it.each([
    ["You run inside Infinitary, not a terminal.", "You run inside Crew, not a terminal."],
    ["Infinitary's design system", "Crew's design system"],
    ["run infinitary-card-axi emit", "run crew-card-axi emit"],
    ["`resources/axi-bin/infinitary-crew-shell`", "`resources/axi-bin/crewmate-shell`"],
    ["run infinitary-crew-axi report", "run crewmate-axi report"],
    ["run infinitary-axi status", "run crew-axi status"],
    ["read .infinitary/settings.json", "read .crew/settings.json"],
    ["under .infinitary-artifacts/run-1", "under .crew-artifacts/run-1"],
    ["requires the status infinitary/queue", "requires the status crew/queue"],
  ])("maps %j", (upstream, crew) => {
    expect(applyWordMap(upstream)).toBe(crew);
  });

  it.each([
    "the captain asks a first mate and a crewmate",
    "emit_card, check_change and report",
    '<figure class="inf-pictures"> data-inf-recommended',
    "@infinitary/ui",
    "@infinitary/queue",
    "INFINITARY_AXI_KEY",
    "Infinitaryish",
    "public at https://github.com/infinitary-labs/infinitary-apps; touch it",
    "https://infinitary.example.com/docs/.infinitary/Infinitary",
  ])("leaves %j as it is", (text) => {
    expect(applyWordMap(text)).toBe(text);
  });

  it("keeps a web address's location and maps the words around it and in its query", () => {
    expect(applyWordMap("Infinitary is at https://github.com/infinitary-labs/infinitary-apps, run infinitary-card-axi")).toBe(
      "Crew is at https://github.com/infinitary-labs/infinitary-apps, run crew-card-axi",
    );
    expect(applyWordMap("`https://${host}/settings/tokens/new?scopes=repo&description=Infinitary`")).toBe(
      "`https://${host}/settings/tokens/new?scopes=repo&description=Crew`",
    );
    expect(applyWordMap("https://example.com/a#Infinitary")).toBe("https://example.com/a#Crew");
  });
});

describe("the host note", () => {
  it("is the one sentence of Crew's own, held by an entry of the exceptions list", () => {
    expect(CREW_HOST_NOTE).toBe("The captain is the person this workspace's documents call the Owner.");
    const list = JSON.parse(readFileSync(new URL("./exceptions/host-note.json", import.meta.url), "utf8")) as {
      exceptions: { crew: string }[];
    };
    expect(list.exceptions[0]?.crew).toContain(JSON.stringify(CREW_HOST_NOTE));
  });
});
