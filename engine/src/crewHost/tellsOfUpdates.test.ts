/** After an update no group's core has a release note of its own (T-072): Crew tells of it once, for the whole workspace. */

import { nameHostClaudeFolder } from "@core/claude/hostFolder";
import { type Core, startCore } from "@core/index";
import { catalogRefreshesSettled } from "@core/pi/modelRuntime";
import { openCheckedDatabase } from "@core/storage/db";
import { SettingsStore } from "@core/storage/settingsStore";
import type { ReleaseTrackingRecord } from "@shared/releaseTracking";
import { afterEach, expect, it } from "vitest";
import { fakeHost, quotaFixture } from "../../tests/helpers/bootedCore";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import { firstStart } from "./firstStart";
import { crewHost } from "./host";

let core: Core | undefined;

afterEach(async () => {
  await core?.dispose();
  core = undefined;
  await catalogRefreshesSettled();
  nameHostClaudeFolder(undefined);
  delete process.env.INFINITARY_QUOTA_FIXTURE_DIR;
  delete process.env.PI_OFFLINE;
});

/** One start and end of a group's core at this version: the titles of its open cards, and what it recorded. */
async function run(
  data: string,
  version: string,
  tells: Pick<ReturnType<typeof crewHost>, "tellsOfUpdates">,
): Promise<{ open: string[]; tracking: ReleaseTrackingRecord }> {
  const { host } = fakeHost(data, true);
  core = await startCore({ ...host, ...tells, app: { ...host.app, version } });
  const open = core.services.supervisor.cards.snapshot().map(({ title }) => title);
  await core.dispose();
  core = undefined;
  const db = openCheckedDatabase(data);
  const tracking = new SettingsStore(db).getReleaseTracking();
  db.close();
  return { open, tracking };
}

it("takes down the note each group's core wrote before, and writes none at the next update", async () => {
  quotaFixture("updates-quota-");
  process.env.PI_OFFLINE = "1";
  const login = scratchDir("updates-login-");
  nameHostClaudeFolder(login);
  const { tellsOfUpdates } = crewHost({
    dataDir: "/data",
    version: "0.3.1",
    built: "/built",
    say: () => {},
  });
  for (const group of ["g-shop-", "g-office-"]) {
    const data = scratchDir(group);
    firstStart(data, login);
    const db = openCheckedDatabase(data);
    const settings = new SettingsStore(db);
    settings.setReleaseTracking({
      ...settings.getReleaseTracking(),
      baseline: { version: "0.2.1", source: null, recordedAt: 1 },
    });
    db.close();

    // As Crew 0.3.0 left each group: one open note, for which the build had no words.
    const before = await run(data, "0.3.0", {});
    expect(before.open).toEqual(["Your app is updated"]);

    const after = await run(data, "0.3.1", tellsOfUpdates ? { tellsOfUpdates } : {});
    expect(after.open).toEqual([]);
    expect(after.tracking.baseline?.version).toBe("0.3.1");
    expect(Object.keys(after.tracking.deliveries)).toEqual(["0.3.0"]);
  }
});
