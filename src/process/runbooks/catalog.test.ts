import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { catalogEntry, portedRunbookIds, RUNBOOK_CATALOG, type RunbookState } from "./catalog.ts";
import { crewSectionsOf, filesNamedBy, parseRunbookManifest, RunbookManifestError } from "./manifest.ts";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const RUNBOOKS = join(ROOT, "resources/process/runbooks");

/** Infinitary's `BUILTIN_RUNBOOK_ORDER`. */
const INFINITARY_ORDER = [
  "sequences", "delivery", "testing", "care", "naming", "programs", "casual-projects", "lessons", "batches",
  "pull-comments", "outside-work-items", "heartbeat", "computer-cleanup", "bring-secrets", "from-firstmate",
  "feedback", "architecture", "formal-verification",
];

const manifestOf = (id: string) => parseRunbookManifest(JSON.parse(readFileSync(join(RUNBOOKS, id, "runbook.json"), "utf8")));
const idsIn = (state: RunbookState) => RUNBOOK_CATALOG.filter((entry) => entry.state === state).map((entry) => entry.id);

describe("the catalog", () => {
  it("holds the 18 in Infinitary's order", () => {
    expect(RUNBOOK_CATALOG.map((entry) => entry.id)).toEqual(INFINITARY_ORDER);
  });

  it("splits 7, 5, 2 and 4 across its four states", () => {
    expect(idsIn("on").sort()).toEqual(["care", "casual-projects", "delivery", "naming", "outside-work-items", "sequences", "testing"]);
    expect(idsIn("off").sort()).toEqual(["architecture", "batches", "formal-verification", "heartbeat", "pull-comments"]);
    expect(idsIn("waiting").sort()).toEqual(["lessons", "programs"]);
    expect(idsIn("not-ported").sort()).toEqual(["bring-secrets", "computer-cleanup", "feedback", "from-firstmate"]);
  });

  it("gives every locked entry its words, and no other entry any", () => {
    for (const entry of RUNBOOK_CATALOG) {
      if (entry.state === "waiting" || entry.state === "not-ported") expect(entry.locked, entry.id).not.toBe("");
      else expect(entry, entry.id).not.toHaveProperty("locked");
    }
  });

  it("looks an entry up by id", () => {
    expect(catalogEntry("care")?.name).toBe("Rigor levels");
    expect(catalogEntry("nope")).toBeUndefined();
    expect(portedRunbookIds()).toHaveLength(14);
  });
});

describe("the ported runbooks", () => {
  it("are exactly the folders of resources/process/runbooks", () => {
    const folders = readdirSync(RUNBOOKS, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    expect(folders.sort()).toEqual(portedRunbookIds().sort());
  });

  for (const id of portedRunbookIds()) {
    describe(id, () => {
      it("has a runbook.json that parses, with the catalog's id, name, description and start", () => {
        const manifest = manifestOf(id);
        const entry = catalogEntry(id);
        expect(manifest.id).toBe(id);
        expect(manifest.name).toBe(entry?.name);
        expect(manifest.description).toBe(entry?.description);
        expect(manifest.startsOff === true).toBe(entry?.state === "off");
      });

      it("has every file its manifest names", () => {
        for (const path of filesNamedBy(manifestOf(id))) expect(existsSync(join(RUNBOOKS, id, path)), `${id}/${path}`).toBe(true);
      });
    });
  }

  it("keeps the crew selectors of care, outside-work-items and formal-verification", () => {
    expect(crewSectionsOf(manifestOf("care")).map((section) => section.when?.care)).toEqual([
      ["quick"],
      ["standard", "reviewed"],
      ["reviewed"],
      ["quick", "standard", "reviewed"],
      undefined,
    ]);
    expect(crewSectionsOf(manifestOf("outside-work-items")).map((section) => section.when)).toEqual([{ sideEffect: [true] }, { reader: [true] }]);
    expect(crewSectionsOf(manifestOf("formal-verification"))[0]?.asks).toEqual([["formal-verification", "formal-verification-none"]]);
  });
});

describe("the manifest reading", () => {
  const base = { id: "x", name: "X", description: "" };

  it("refuses a field it does not know, and names its path", () => {
    expect(() => parseRunbookManifest({ ...base, extra: 1 })).toThrow(/\.extra/);
    expect(() => parseRunbookManifest({ ...base, crew: { file: "a.md", when: { moon: ["full"] } } })).toThrow(RunbookManifestError);
  });

  it("refuses a value of the wrong kind", () => {
    expect(() => parseRunbookManifest({ ...base, id: "Not An Id" })).toThrow(/\.id/);
    expect(() => parseRunbookManifest({ ...base, startsOff: false })).toThrow(/\.startsOff/);
    expect(() => parseRunbookManifest({ ...base, wakes: ["lunch"] })).toThrow(/\.wakes/);
    expect(() => parseRunbookManifest({ ...base, crew: [{ file: "a.md", when: { place: ["moon"] } }] })).toThrow(RunbookManifestError);
  });

  it("reads a lone crew section and a list of them alike", () => {
    expect(crewSectionsOf(parseRunbookManifest({ ...base, crew: { file: "a.md" } }))).toEqual([{ file: "a.md" }]);
    expect(crewSectionsOf(parseRunbookManifest({ ...base, crew: [{ file: "a.md" }, { file: "b.md" }] }))).toHaveLength(2);
    expect(crewSectionsOf(parseRunbookManifest(base))).toEqual([]);
  });
});
