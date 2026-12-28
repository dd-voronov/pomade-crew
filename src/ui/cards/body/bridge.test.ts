import { describe, expect, it } from "vitest";

import { BRIDGE_HASH, BRIDGE_SCRIPT } from "./bridge";
import { PAGE_SCRIPT, PAGE_SCRIPT_HASH } from "./pageScript";

describe("a script of a card's body", () => {
  it.each([
    ["the bridge", BRIDGE_SCRIPT, BRIDGE_HASH],
    ["the kit's page script", PAGE_SCRIPT, PAGE_SCRIPT_HASH],
  ])("is the one the policy lets run: %s", async (_what, script, hash) => {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(script)));
    expect(hash).toBe(`sha256-${btoa(String.fromCharCode(...digest))}`);
    expect(script).not.toMatch(/<\/script|<!--/i);
  });

  it("draws the comments' marks in the theme's accent, not in the kit's blue", () => {
    expect(PAGE_SCRIPT).toContain("var(--accent) 14%");
    // What is left names the colour and draws nothing with it.
    expect(PAGE_SCRIPT.match(/79, 184, 216/g)).toHaveLength(1);
    expect(PAGE_SCRIPT).not.toContain("${BLUE}");
  });
});
