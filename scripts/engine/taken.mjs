// What is taken from Infinitary: its core whole, with the files it reads, and what its own tests need.

import { readFileSync } from "node:fs";

/** What the core's tests import or read outside the core, one path a line. `engine:typecheck` names what is missing. */
const FOR_TESTS = readFileSync(new URL("./taken-for-tests.txt", import.meta.url), "utf8").trim().split("\n");

export const TAKEN = [
  "LICENSE",
  "NOTICE",
  "src/core",
  "src/shared",
  "resources",
  // The changes Infinitary makes to packages it uses, as `engine:install` applies them.
  ...["@aws-sdk__credential-provider-login@3.972.79", "@aws-sdk__credential-provider-sso@3.973.16", "@aws-sdk__token-providers@3.1138.0", "@earendil-works__pi-ai@1.10.0", "@earendil-works__pi-coding-agent@1.10.0", "@vitest__runner@4.1.12", "@vitest__spy@4.1.12", "vitest@4.1.12"].map((name) => `patches/${name}.patch`),
  // The versions of every package, which `engine/package-lock.json` is held to.
  "pnpm-lock.yaml",
  // How its tests run: the groups of them, some listed in the settings of its linter.
  "vitest.config.ts",
  "biome.json",
  // The build facts the core imports.
  "packaging/release-identity.json",
  "packaging/release-source.json",
  "packaging/mac-installation.json",
  ...FOR_TESTS,
];

/** Under a path above, and left where it is: the voice's model, the pictures of Infinitary's README, and the largest fixtures, which no test of the core reads. */
export const LEFT_OUT = ["resources/silero-vad", "resources/readme", "tests/fixtures/phone-changes", "tests/fixtures/journey-timing"];

/** Records a phone made, whose names stand in its sealed letters too: the file goes to its place, the text stays. */
export const TEXT_AS_WRITTEN = ["PhonePush.json", "PhoneProjectFocus.generated.json"].map((name) => `ios/Infinitary/InfinitaryKit/Tests/InfinitaryKitTests/Fixtures/${name}`);

/** Whose code this is, and data that names packages: never in Crew's words. */
export const AS_WRITTEN = (path) => ["LICENSE", "NOTICE", "pnpm-lock.yaml"].includes(path) || path.startsWith("patches/");
