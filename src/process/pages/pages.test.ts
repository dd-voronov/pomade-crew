// The pages of `docs/process/` are what the code builds: a page that differs, a page missing or a
// file no page names fails. `npm run process:pages` writes them (CREW_WRITE_PAGES=1).

import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { WAKE_INDEX, WORD_INDEX } from "../messages/index.ts";
import { RUNBOOK_CATALOG } from "../runbooks/catalog.ts";
import { TOOL_INVENTORY } from "../tools/inventory.ts";
import { firstmatePrompt, crewmatePrompt, reviewerBrief, planBrief } from "./agentTexts.ts";
import { countsByKind, KINDS, processRecords } from "./inventoryPages.ts";
import { verbatim } from "./markdown.ts";
import { PAGES_DIR, processPages } from "./pages.ts";

const repo = fileURLToPath(new URL("../../..", import.meta.url));
const pages = processPages();

if (process.env.CREW_WRITE_PAGES === "1") {
  rmSync(join(repo, PAGES_DIR), { recursive: true, force: true });
  for (const page of pages) {
    mkdirSync(dirname(join(repo, page.path)), { recursive: true });
    writeFileSync(join(repo, page.path), page.text);
  }
}

function onDisk(path: string): string | undefined {
  try {
    return readFileSync(join(repo, path), "utf8");
  } catch {
    return undefined;
  }
}

describe("the pages of the ported process", () => {
  for (const page of pages) {
    it(`${page.path} is what the code builds (run npm run process:pages)`, () => {
      expect(onDisk(page.path)).toBe(page.text);
    });
  }

  it("holds no page the code does not build", () => {
    const built = new Set(pages.map((page) => page.path.slice(PAGES_DIR.length + 1)));
    expect(readdirSync(join(repo, PAGES_DIR)).filter((name) => !built.has(name))).toEqual([]);
  });

  it("shows each text exactly as built", () => {
    const text = (name: string): string => pages.find((page) => page.path === `${PAGES_DIR}/${name}`)?.text ?? "";
    expect(text("firstmate.md")).toContain(verbatim(firstmatePrompt()));
    expect(text("crewmate-quick-fix.md")).toContain(verbatim(crewmatePrompt("quick")));
    expect(text("crewmate-careful-build.md")).toContain(verbatim(crewmatePrompt("reviewed")));
    expect(text("reviewer.md")).toContain(verbatim(reviewerBrief()));
    expect(text("plan-brief.md")).toContain(verbatim(planBrief()));
  });
});

describe("the inventory's counts", () => {
  it("add up to the manifest's rows", () => {
    const records = processRecords();
    const counts = countsByKind(records);
    const sum = KINDS.reduce((total, kind) => total + counts[kind].ported + counts[kind].waiting + counts[kind]["not-ported"], 0);
    expect(sum).toBe(records.rows.length);
  });

  it("count every runbook, tool and message once", () => {
    const inventory = pages.find((page) => page.path.endsWith("inventory.md"))?.text ?? "";
    expect(inventory).toContain(`Infinitary has ${RUNBOOK_CATALOG.length}`);
    expect(inventory).toContain(`| **All** | ${TOOL_INVENTORY.length} |`);
    expect(inventory).toContain(`| **All** | ${Object.keys(WAKE_INDEX).length + WORD_INDEX.length} |`);
  });
});
