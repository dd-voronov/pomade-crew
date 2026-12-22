// Every stand-in under `src/process/local/` has its manifest row: the upstream module it stands for
// is named in the manifest, so the inventory lists it with its reason (docs/ARCHITECTURE.md, "Ported
// process", "The manifest").

import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { diskFiles } from "./frame/diskFiles.ts";
import { loadManifest } from "./frame/records.ts";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const LOCAL = "src/process/local/";

/** The stand-ins not at their module's mirrored path: the packages, and two kept at the root. */
const UNMIRRORED: Readonly<Record<string, string | null>> = {
  "typebox.ts": null,
  "typeboxSchema.ts": null,
  "zod.ts": null,
  "toon.ts": null,
  "axiSdk.ts": null,
  "names.ts": "src/core/axi/names.ts",
  "contracts.ts": "src/shared/personal/contracts.ts",
};

/** The upstream module a stand-in stands for, or `null` for a package's. */
function upstreamOf(standIn: string): string | null {
  const rest = standIn.slice(LOCAL.length);
  return rest in UNMIRRORED ? (UNMIRRORED[rest] ?? null) : `src/${rest}`;
}

describe("the stand-ins", () => {
  const files = diskFiles(repo);
  const { rows } = loadManifest(files);
  const named = new Set(rows.map((row) => row.upstream));
  const standIns = files.list(LOCAL);

  it("are there to check", () => {
    expect(standIns.length).toBeGreaterThan(0);
  });

  it("each have a manifest row for the module they stand for", () => {
    const missing = standIns.filter((standIn) => {
      const upstream = upstreamOf(standIn);
      return upstream !== null && !named.has(upstream);
    });
    expect(missing).toEqual([]);
  });
});
