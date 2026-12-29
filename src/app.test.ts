import { globSync, readFileSync } from "node:fs";

import { parseManifest } from "pomade-kit/protocol";
import { expect, it } from "vitest";

import manifest from "../app/manifest.json" with { type: "json" };
import { APP_ID, APP_VERSION } from "./app";

it("ships a manifest Pomade accepts", () => {
  expect(parseManifest(manifest)).toMatchObject({ ok: true });
  expect(APP_ID).toBe("pomade-crew");
});

it("has the pictures and the screen its rows name", () => {
  for (const { icon, screen } of [manifest.groupRow, manifest.workspaceRow]) {
    expect(readFileSync(new URL(`../app/${icon}`, import.meta.url), "utf8")).toContain("currentColor");
    expect(Object.keys(manifest.screens)).toContain(screen);
  }
});

it("has one version in the manifest and the package", () => {
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  expect(APP_VERSION).toBe(version);
});

/** The files that name Crew's methods, whoever serves them. */
const naming = globSync("**/*.ts", { cwd: import.meta.dirname, exclude: (name) => name === "ui" || name === "backend" || name === "command" || name.endsWith(".test.ts") }).filter((file) =>
  /^export const \w+_METHODS\b/m.test(readFileSync(new URL(file, import.meta.url), "utf8")),
);

it.each(naming)("has the methods of %s in the manifest, without which Pomade refuses them", async (file) => {
  const module = (await import(new URL(file, import.meta.url).href)) as Record<string, unknown>;
  const methods = Object.entries(module).flatMap(([name, value]) => (name.endsWith("_METHODS") ? Object.values(value as Record<string, string>) : []));
  expect(methods).not.toEqual([]);
  expect(methods.filter((method) => !manifest.api.includes(method))).toEqual([]);
});
