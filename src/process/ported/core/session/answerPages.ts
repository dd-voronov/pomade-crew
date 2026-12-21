import { Type } from "../../../local/typebox.ts";

/**
 * The first mate's tool answers, paged inside what its model client takes
 * whole (`ControlProfile.toolAnswerWhole`). A client that cuts a longer
 * answer on its own - Antigravity's program keeps only its two ends, and
 * the first mate has no file tool to open the whole one the program saves
 * (docs/antigravity-client.md, "The first mate's seat") - would otherwise
 * hand the first mate part of an answer without saying so (INF-8950,
 * finding 1). A longer answer arrives as its first page, which names how
 * the rest is read; the rest is read from the answer the host keeps, never
 * by running the tool again, so a page never repeats a tool's effect and
 * every page comes from the same answer.
 */

export const READ_MORE_TOOL_NAME = "read_more";


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 191
  {
    name: READ_MORE_TOOL_NAME,
    label: "Read more",
    description:
      "Read on in a tool answer that did not fit one read: answer comes from its page line, offset from its first page's pageOffsets, or nextOffset.",
    parameters: Type.Object({
      answer: Type.String(),
      offset: Type.Integer({ minimum: 1 }),
    }),
  },
];
