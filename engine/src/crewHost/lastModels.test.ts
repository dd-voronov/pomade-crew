/** A whole core goes by the models its account had last (`HostCapabilities.goesByLastModels`), with nothing read yet. */

import { nameHostClaudeFolder } from "@core/claude/hostFolder";
import { type Core, startCore } from "@core/index";
import { catalogRefreshesSettled } from "@core/pi/modelRuntime";
import { openCheckedDatabase } from "@core/storage/db";
import { SettingsStore } from "@core/storage/settingsStore";
import { afterEach, expect, it } from "vitest";
import { fakeHost, quotaFixture } from "../../tests/helpers/bootedCore";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import { ACCOUNT, firstStart } from "./firstStart";

let core: Core | undefined;

afterEach(async () => {
  await core?.dispose();
  core = undefined;
  await catalogRefreshesSettled();
  nameHostClaudeFolder(undefined);
  delete process.env.INFINITARY_QUOTA_FIXTURE_DIR;
  delete process.env.PI_OFFLINE;
});

it("a start goes by the last run's list, with a model the shipped one does not name", async () => {
  const data = scratchDir("last-models-");
  const folder = scratchDir("last-models-login-");
  quotaFixture("last-models-quota-");
  process.env.PI_OFFLINE = "1";
  nameHostClaudeFolder(folder);
  firstStart(data, folder);
  const db = openCheckedDatabase(data);
  new SettingsStore(db).setServedBaselines({
    [ACCOUNT]: ["claude-sonnet-5-5", "claude-sonnet-5-6"],
  });
  db.close();
  core = await startCore({ ...fakeHost(data).host, goesByLastModels: true });
  const { servedModels } = core.services;
  expect(servedModels.read(ACCOUNT)).toBeUndefined();
  expect(servedModels.models(ACCOUNT)).toEqual([
    { id: "claude-sonnet-5-5" },
    { id: "claude-sonnet-5-6" },
  ]);
});
