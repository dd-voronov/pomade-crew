// The comparison check: every ported file differs from its upstream copy only by words of the map,
// declared plumbing and cuts, and entries of the exceptions list (docs/ARCHITECTURE.md, "Ported
// process"). Its findings name the file and line of each other difference.

import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

import { checkPortedProcess, formatFindings } from "./frame/check.ts";
import { diskFiles } from "./frame/diskFiles.ts";

const repo = fileURLToPath(new URL("../..", import.meta.url));

it("holds every ported file unchanged from its upstream copy but for the map, plumbing and exceptions", () => {
  expect(formatFindings(checkPortedProcess(diskFiles(repo)))).toBe("");
});
