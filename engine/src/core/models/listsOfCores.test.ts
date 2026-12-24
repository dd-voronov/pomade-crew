import { describe, expect, it } from "vitest";
import { OwnCore } from "../ownCore";
import { sharedAmongCores } from "./listsOfCores";
import type { CatalogReadResult } from "./servedModels";

const ACCOUNT = { accountId: "acct_crew", providerId: "anthropic-claude" };
const LIST: CatalogReadResult = { status: "ok", models: [{ id: "claude-opus-4-8" }] };
const steppedAside = async (): Promise<CatalogReadResult> => ({ status: "deferred" });

describe("one account's list for several cores", () => {
  it("is given to a core whose read stepped aside for another's", async () => {
    let land: (result: CatalogReadResult) => void = () => {};
    const reading = new Promise<CatalogReadResult>((resolve) => {
      land = resolve;
    });
    const first = new OwnCore().run(() => sharedAmongCores(() => "/a", () => reading)(ACCOUNT));
    const second = new OwnCore().run(() => sharedAmongCores(() => "/a", steppedAside)(ACCOUNT));
    land(LIST);
    expect(await first).toEqual(LIST);
    expect(await second).toEqual(LIST);
  });

  it("is given to a core that starts while another's session has the folder", async () => {
    await new OwnCore().run(() => sharedAmongCores(() => "/b", async () => LIST)(ACCOUNT));
    expect(await new OwnCore().run(() => sharedAmongCores(() => "/b", steppedAside)(ACCOUNT))).toEqual(
      LIST,
    );
  });

  it("is of that folder alone, and never a failed one", async () => {
    const failed = async (): Promise<CatalogReadResult> => ({ status: "failed", reason: "empty" });
    await new OwnCore().run(() => sharedAmongCores(() => "/c", failed)(ACCOUNT));
    for (const folder of ["/c", "/d"])
      expect(
        await new OwnCore().run(() => sharedAmongCores(() => folder, steppedAside)(ACCOUNT)),
      ).toEqual({ status: "deferred" });
  });

  it("is not kept where one core has the process", async () => {
    await sharedAmongCores(() => "/e", async () => LIST)(ACCOUNT);
    expect(await sharedAmongCores(() => "/e", steppedAside)(ACCOUNT)).toEqual({ status: "deferred" });
  });
});
