import { describe, expect, it } from "vitest";

import { BRIDGE_HASH, BRIDGE_SCRIPT } from "./bridge";

describe("the bridge of a card's body", () => {
  it("is the script the policy lets run", async () => {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(BRIDGE_SCRIPT)));
    expect(BRIDGE_HASH).toBe(`sha256-${btoa(String.fromCharCode(...digest))}`);
    expect(BRIDGE_SCRIPT).not.toContain("</script");
  });
});
