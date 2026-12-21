import { cutText, cutTextEnd } from "@shared/textCut";


// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 72
  truncatedText: ({ keep, omitted, file, text, limit }: { keep: string; omitted: number; file: string; text: string; limit: number }) =>
  keep === "tail"
    ? `[truncated ${omitted} earlier characters; full text: ${file}]\n${cutTextEnd(text, limit).trimStart()}`
    : `${cutText(text, limit).trimEnd()}\n[truncated ${omitted} more characters; full text: ${file}]`,
};
