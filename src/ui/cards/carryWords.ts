import { plural } from "../session/heldLines";

/** What goes along whichever button is pressed; "" for words alone, which plainly do. */
export function carryWords({ typed, files, comments }: { typed: boolean; files: number; comments: number }): string {
  if (files + comments === 0) return "";
  const parts = [...(typed ? ["your message"] : []), ...(files > 0 ? [plural(files, "file")] : []), ...(comments > 0 ? [plural(comments, "comment")] : [])];
  const said = parts.length === 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
  return `${said.charAt(0).toUpperCase()}${said.slice(1)} ${parts.length > 1 || files + comments > 1 ? "go" : "goes"} with any button`;
}
