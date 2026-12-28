import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readOwnFolder } from "@core/claude/claudeAuth";
import { nameHostClaudeFolder } from "@core/claude/hostFolder";
import { openCheckedDatabase } from "@core/storage/db";
import { SettingsStore } from "@core/storage/settingsStore";
import type { HostProjects } from "@core/workspace/hostProjects";
import { MANAGED_POLICY_KEYS } from "@shared/managedPolicy";
import { CLAUDE_PROVIDER_ID } from "@shared/providers";
import { afterEach, describe, expect, it } from "vitest";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import { firstStart } from "./firstStart";
import { crewHost } from "./host";
import { CREW_POLICY, crewPolicy } from "./policy";

describe("Crew as the core's host", () => {
  afterEach(() => nameHostClaudeFolder(undefined));

  it("turns off by policy what Crew leaves out, with nothing of this computer read", async () => {
    const policy = await crewPolicy(join(scratchDir("crew-host-"), "none"));
    const { effective, sources } = policy.current();
    policy.stop();
    expect(effective).toMatchObject(CREW_POLICY);
    expect(sources).toHaveLength(1);
    expect(sources[0]?.problem).toBeUndefined();
    expect(MANAGED_POLICY_KEYS).toEqual(expect.arrayContaining(Object.keys(CREW_POLICY)));
  });

  it("gives a new data folder the one account in the host's folder, and no panels", () => {
    const data = join(scratchDir("crew-host-"), "g-one");
    const folder = join(scratchDir("crew-host-agent-"), "Crew-agent");
    mkdirSync(folder);
    nameHostClaudeFolder(folder);
    firstStart(data, folder);
    const registry = readFileSync(join(data, "accounts", "registry.json"), "utf8");
    const { accounts } = JSON.parse(registry) as { accounts: { id: string }[] };
    expect(accounts).toHaveLength(1);
    expect(readOwnFolder(join(data, "accounts", CLAUDE_PROVIDER_ID, accounts[0]?.id ?? ""))).toBe(
      folder,
    );
    const db = openCheckedDatabase(data);
    expect(new SettingsStore(db).getPersonalPanels().enabled).toBe(false);
    db.close();

    firstStart(data, folder);
    expect(readFileSync(join(data, "accounts", "registry.json"), "utf8")).toBe(registry);
  });

  it("hands the core Crew's word on what a restart holds, when there is one", () => {
    const given = { dataDir: "/data", version: "1.0.0", built: "/built", say: () => {} };
    const restartHold = {
      begin: () => {},
      holds: () => false,
      release: () => {},
      attach: () => {},
    };
    expect(crewHost({ ...given, restartHold }).restartHold).toBe(restartHold);
    expect(crewHost(given)).not.toHaveProperty("restartHold");
  });

  it("offers the core no window, no browser, no update, and in another home no Keychain", async () => {
    const host = crewHost({ dataDir: "/data", version: "1.0.0", built: "/built", say: () => {} });
    expect(host.asksNobody).toBe(true);
    expect(host.app.resourcesDir).toBe(join("/built", "resources"));
    for (const absent of [
      "browser",
      "voice",
      "capture",
      "secrets",
      "macUpdates",
      "relaunch",
      "panelProcess",
      "awake",
    ] as const)
      expect(host[absent]).toBeUndefined();
    expect(await host.keychain.readGenericPassword({ service: "any" })).toEqual({ kind: "absent" });
  });

  it("gives the core a word for this Mac in place of its name", () => {
    const { app } = crewHost({ dataDir: "/data", version: "1.0.0", built: "/built", say: () => {} });
    expect(app.computerName).toBe("This Mac");
  });

  it("names the core the folder of its working copies, when Crew gives one", () => {
    const given = { dataDir: "/data", version: "1.0.0", built: "/built", say: () => {} };
    expect(crewHost({ ...given, copiesDir: "/copies" }).app.workingCopiesDir).toBe("/copies");
    expect(crewHost(given).app).not.toHaveProperty("workingCopiesDir");
  });

  it("hands the core what Crew says of folders without git, and nothing when Crew says nothing", () => {
    const started = { dataDir: "/data", version: "1.0.0", built: "/built", say: () => {} };
    const folders = {
      withoutGit: async () => undefined,
      closed: async () => undefined,
      takenBy: async () => undefined,
    };
    expect(crewHost({ ...started, folders }).folders).toBe(folders);
    expect(crewHost(started)).not.toHaveProperty("folders");
  });

  it("hands the core Crew's hand in the list of projects, which is Pomade's", () => {
    const given = { dataDir: "/data", version: "1.0.0", built: "/built", say: () => {} };
    const projects = { closed: () => undefined } as unknown as HostProjects;
    expect(crewHost({ ...given, projects }).projects).toBe(projects);
    expect(crewHost(given)).not.toHaveProperty("projects");
  });
});
