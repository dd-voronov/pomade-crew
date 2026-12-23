import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import { noRequest } from "./host";
import { createServedStarters, servedStartersFile } from "./models/servedStarters";
import type { CrewSupervisor } from "./orchestrator/crewSupervisor";
import type { ManagedPolicyOwner } from "./policy/managedPolicy";
import { createQuotaHttp } from "./quota/http";
import { startHomeUpdateChecker } from "./update/homeUpdateChecker";

describe("a host that asks nobody", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads no release, whatever asks for one", async () => {
    const fetched = vi.fn(() => Promise.reject(new Error("no connection")));
    vi.stubGlobal("fetch", fetched);
    const dir = scratchDir("asks-nobody-");
    const checker = startHomeUpdateChecker({
      host: {
        app: {
          version: "1.0.0",
          platform: "darwin",
          packaged: true,
          userDataDir: dir,
          appDir: dir,
          resourcesDir: dir,
        },
        asksNobody: true,
        openExternal: async () => {},
      },
      supervisor: {
        updates: { resumingAfterUpdate: () => [] } as unknown as CrewSupervisor["updates"],
      },
      policy: {
        ready: Promise.resolve(),
        current: () => ({ effective: {}, sources: [] }),
        subscribe: () => () => {},
      } as unknown as ManagedPolicyOwner,
    });
    expect((await checker.checkNow()).updateAvailable).toBe(false);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("asks no vendor for an allowance and takes it as no connection", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    await expect(
      createQuotaHttp(noRequest)("https://api.anthropic.com/api/oauth/usage", { headers: {} }),
    ).rejects.toMatchObject({ failure: "network" });
    expect(fetched).not.toHaveBeenCalled();
  });

  it("reads no starting levels and keeps the build's own", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    const file = join(scratchDir("asks-nobody-"), "starters.json");
    const settings = servedStartersFile(file);
    await createServedStarters({ settings, fetchImpl: noRequest, now: () => 1 }).refresh();
    expect(settings.getServedStarters()).toBeNull();
    expect(fetched).not.toHaveBeenCalled();
  });
});
