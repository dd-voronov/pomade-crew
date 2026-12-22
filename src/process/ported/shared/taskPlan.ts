import { zodRefusal } from "../../local/shared/zodRefusal.ts";


// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 64
  planRefused: ({ parsed, raw }: { parsed: { error: { message: string } }; raw: unknown }) =>
    `plan was refused: ${zodRefusal(parsed.error, { input: raw, prefix: "plan" })} Give a list of items, each with a label, a short label and a state of done, current, next or skipped.`,
};
