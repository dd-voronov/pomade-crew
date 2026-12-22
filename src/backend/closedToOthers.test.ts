import type { ApiHandler } from "pomade-kit/sdk";
import { expect, it, vi } from "vitest";

import { closedToOthers } from "./closedToOthers.ts";

it("answers this app on every method, and another caller on the named reads alone", async () => {
  const read = vi.fn<ApiHandler>(() => "read");
  const later = vi.fn<ApiHandler>(() => "done");
  const service = closedToOthers({ "things.read": read, "things.later": later }, ["things.read"]);
  const call = async (method: string, from: string) => service[method]?.({ id: 1 }, { from });

  await expect(call("things.later", "pomade-runner")).rejects.toMatchObject({ code: "capability-denied", message: "Crew alone may call things.later." });
  expect(later).not.toHaveBeenCalled();
  expect(await call("things.read", "pomade-runner")).toBe("read");
  expect(await call("things.later", "pomade-crew")).toBe("done");
  expect(later).toHaveBeenCalledExactlyOnceWith({ id: 1 }, { from: "pomade-crew" });
});
