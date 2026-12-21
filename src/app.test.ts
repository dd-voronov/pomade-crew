import { readFileSync } from "node:fs";

import { parseManifest } from "pomade-kit/protocol";
import { expect, it } from "vitest";

import manifest from "../app/manifest.json" with { type: "json" };
import { APP_ID, APP_VERSION } from "./app";

it("ships a manifest Pomade accepts", () => {
  expect(parseManifest(manifest)).toMatchObject({ ok: true });
  expect(APP_ID).toBe("pomade-crew");
});

it("has one version in the manifest and the package", () => {
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  expect(APP_VERSION).toBe(version);
});
