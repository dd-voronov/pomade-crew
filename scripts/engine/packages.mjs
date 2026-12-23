// npm run engine:packages
// Writes the package files of `engine/` anew from Infinitary's lockfile, after a newer pin or a change to the lists
// here: the packages the engine and its tests name, in its versions, and everything below them in its versions too.
// The result goes into the patch that holds them: npm run engine:patch -- H00-own-build.

import { execFileSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { overridesFor, readPnpmLock, strangers } from "./lockfile.mjs";
import { ENGINE } from "./tree.mjs";

/** What the core loads as it runs. */
const RUNS_WITH = [
  "@anthropic-ai/claude-agent-sdk",
  "@anthropic-ai/sdk",
  "@aws-sdk/client-bedrock-runtime",
  "@aws-sdk/credential-provider-ini",
  "@earendil-works/pi-ai",
  "@earendil-works/pi-coding-agent",
  "@grpc/grpc-js",
  "@modelcontextprotocol/client",
  "@modelcontextprotocol/sdk",
  "@smithy/core",
  "@toon-format/toon",
  "axi-sdk-js",
  "better-sqlite3",
  "dugite",
  "htmlparser2",
  "koffi",
  "onnxruntime-common",
  "onnxruntime-node",
  "qrcode-generator",
  "typebox",
  "typescript",
  "ws",
  "zod",
];
/** What its types, its tests and its build need besides. */
const MADE_WITH = [
  "@modelcontextprotocol/server",
  "@playwright/test",
  "@types/better-sqlite3",
  "@types/node",
  "@types/react",
  "@types/react-dom",
  "@types/ws",
  "ajv",
  "electron-updater",
  "protobufjs",
  "react",
  "react-dom",
  "tsrs",
  "vite",
  "vitest",
  "zustand",
];

const pnpm = readPnpmLock(readFileSync(join(ENGINE, "pnpm-lock.yaml"), "utf8"));
const at = (names) => Object.fromEntries(names.map((name) => [name, pnpm.direct.get(name)]));
const manifest = {
  name: "pomade-crew-engine",
  version: "0.0.0",
  description: "Infinitary's core, taken into Crew (docs/ARCHITECTURE.md, \"The engine\")",
  license: "MIT",
  private: true,
  type: "module",
  dependencies: at(RUNS_WITH),
  devDependencies: at(MADE_WITH),
  overrides: overridesFor([...RUNS_WITH, ...MADE_WITH], pnpm),
};
writeFileSync(join(ENGINE, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
const lock = join(ENGINE, "package-lock.json");
rmSync(lock, { force: true });
execFileSync("npm", ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: ENGINE, stdio: "inherit" });
const other = strangers(JSON.parse(readFileSync(lock, "utf8")), pnpm);
if (other.length > 0) {
  console.error(`npm chose other versions than Infinitary's lockfile:\n${other.join("\n")}`);
  process.exitCode = 1;
}
