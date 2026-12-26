import { expect, it } from "vitest";

import { CLIENT_TOOL_LINES, OWN_TOOL_LINES } from "../../engine/src/core/tasks/ownToolLines.ts";
import { LEFT_OUT_PARTS } from "./leftOut.ts";
import { CLAUDE_TOOL_WORDS, TOOL_WORDS } from "./toolWords.ts";

/** What the engine has a reading for of its own, from what the call was given. */
const READ_FROM_THE_CALL = ["web_search", "generate_image", "Bash", "Edit", "Glob", "Grep", "NotebookEdit", "Read", "WebFetch", "WebSearch", "Write"];

it("has a line in plain words for every tool an agent of Crew's has", () => {
  const tools = [...Object.keys(TOOL_WORDS).filter((name) => !name.startsWith("pomade-crew-")), ...Object.keys(CLAUDE_TOOL_WORDS)];
  const lines = { ...OWN_TOOL_LINES, ...CLIENT_TOOL_LINES };
  expect(tools.filter((name) => !(name in lines)).sort()).toEqual([...READ_FROM_THE_CALL].sort());
  const leftOut: readonly string[] = Object.values(LEFT_OUT_PARTS).flatMap((part) => ("tools" in part ? part.tools : []));
  expect(Object.keys(lines).filter((name) => !tools.includes(name) && !leftOut.includes(name))).toEqual([]);
});
