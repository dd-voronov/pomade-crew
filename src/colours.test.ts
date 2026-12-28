import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

const COLOUR = /#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|(?:color|background|border|fill|stroke|shadow)[\w-]*\s*[:=][^;{}\n]*?\b(?:white|black|gr[ae]y|red|green|blue|orange|yellow)\b/gi;
/** Without the comments and the names of tokens, which name colours too. */
const coloursIn = (text: string): string[] => text.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$|--[\w-]+/gm, "").match(COLOUR) ?? [];

it("the pages, a card's body and the icon have no colour of their own: every one comes from Pomade's theme", () => {
  const ui = fileURLToPath(new URL("ui/", import.meta.url));
  const files = readdirSync(ui, { recursive: true, encoding: "utf8" })
    // The page script names the kit's colours, to put the theme's in their place.
    .filter((path) => /\.(?:css|tsx?|html)$/.test(path) && !path.endsWith(".test.ts") && !path.endsWith("pageScript.ts"))
    .map((path) => ui + path);
  expect(files.length).toBeGreaterThan(100);
  const icon = fileURLToPath(new URL("../app/icon.svg", import.meta.url));
  expect([...files, icon].flatMap((path) => coloursIn(readFileSync(path, "utf8")).map((colour) => `${path}: ${colour}`))).toEqual([]);
});

it("a fixed colour is told from a token and a word", () => {
  for (const text of ["color: #fff", "background: rgba(0, 0, 0, .1)", "border: 1px solid white", 'stroke="#5a6b7a"', "stroke='white'"]) expect(coloursIn(text)).not.toEqual([]);
  for (const text of ["color: var(--tab-tint-red)", "white-space: nowrap", "color: currentColor", "/* color: #fff */"]) expect(coloursIn(text)).toEqual([]);
});
