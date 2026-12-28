import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { tempFolder } from "../tasks.fixture.ts";
import { realOf } from "../engine/readOnlyFolders.ts";
import type { Reading } from "./readingLock.ts";
import { modelRuns } from "./runs.ts";

const signal = new AbortController().signal;

describe("a run of Claude Code", () => {
  /** A stand-in for `claude` that does `what`. */
  function claude(what: string, runMs?: number) {
    const root = tempFolder();
    const bin = join(root, "bin");
    mkdirSync(bin);
    const noted = join(root, "noted.json");
    writeFileSync(join(bin, "main.mjs"), `import { readFileSync, writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(noted)}, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), input: readFileSync(0, "utf8"), config: process.env.CLAUDE_CONFIG_DIR }));\n${what}\n`);
    writeFileSync(join(bin, "claude"), `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec "${process.execPath}" "${join(bin, "main.mjs")}" "$@"\n`);
    chmodSync(join(bin, "claude"), 0o755);
    const ask = modelRuns({ folder: join(root, "empty"), configDir: join(root, "crew"), home: root, env: { PATH: `${bin}:/usr/bin:/bin` }, ...(runMs === undefined ? {} : { runMs }) });
    return { root, run: (reading?: Reading) => ask({ model: "haiku", effort: "low" }, { rules: "RULES", text: "-p is my message", form: { type: "object" }, ...(reading ? { reading } : {}), signal }), noted: () => JSON.parse(readFileSync(noted, "utf8")) as { args: string[]; cwd: string; input: string; config: string } };
  }
  const says = (result: object): string => `console.log(JSON.stringify(${JSON.stringify({ type: "result", ...result })}));`;

  it("has no tools, no settings and no session, and gives the form", async () => {
    const { run, noted, root } = claude(says({ result: "{}", structured_output: { requests: [] }, total_cost_usd: 0.002 }));
    expect(await run()).toEqual({ form: { requests: [] }, said: "{}", costUsd: 0.002 });
    const { args, cwd, input, config } = noted();
    expect(args).toEqual(["-p", "--system-prompt", "RULES", "--json-schema", '{"type":"object"}', "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence", "--output-format", "json", "--model", "haiku", "--effort", "low", "--tools", ""]);
    expect({ cwd, input, config }).toEqual({ cwd: join(root, "empty"), input: "-p is my message", config: join(root, "crew") });
  });

  it.runIf(process.platform === "darwin")("that reads is in the workspace under the lock, with its input and its form as any other", async () => {
    const { run, noted, root } = claude(says({ result: "{}", structured_output: { reply: "Yes." }, total_cost_usd: 0.002 }));
    const workspace = realOf(join(root, "ws"));
    mkdirSync(join(workspace, "closed"), { recursive: true });
    expect(await run({ workspace, closed: [join(workspace, "closed")] })).toMatchObject({ form: { reply: "Yes." } });
    const { args, cwd, input } = noted();
    expect({ cwd, input }).toEqual({ cwd: workspace, input: "-p is my message" });
    expect(args).toContain("Read,Glob,Grep");
    expect(args.at(-1)).toContain("dontAsk");
  });

  it.each([
    ["Not logged in · Please run /login", { none: "Claude is signed out.", next: false }],
    ["You've hit your session limit · resets 9pm", { none: "The allowance is used up.", next: true }],
    ["There's an issue with the selected model (haiku).", { none: "This account does not have the model haiku.", next: true }],
    ["API Error: 529 overloaded", { none: "Claude does not answer now: API Error: 529 overloaded", next: false }],
    ["I'd rather not.", { said: "I'd rather not.", costUsd: 0 }],
  ])("that ends with %s", async (result, end) => {
    expect(await claude(says({ result })).run()).toEqual(end);
  });

  it("is ended when it takes too long", async () => {
    expect(await claude("setInterval(() => {}, 1000);", 700).run()).toEqual({ said: "it took too long", costUsd: 0 });
  });
});
