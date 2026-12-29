// The folder of the Owner's files as the First Mate's screen shows it: what lies there, whoever put it there, and which
// requests and conversations each belongs to.

import type { FilesAnswer, FolderFile } from "../../firstMate/api.ts";
import { COPIES_FOLDER } from "./files.ts";
import type { Requests } from "./record.ts";
import { filesIn, isOver, refOf } from "./shapes.ts";

export function folderFiles(record: Pick<Requests, "folder" | "messages" | "requests" | "conversations">): FilesAnswer {
  const partsWith = (id: string): Pick<FolderFile, "of" | "unsorted"> => {
    const names = ({ files = [] }: { files?: readonly { id: string }[] }): boolean => files.some((file) => file.id === id);
    return {
      of: [
        ...record.requests().flatMap((request): FolderFile["of"] => (names(request) ? [{ kind: "request", ...refOf(request), isOpen: !isOver(request) }] : [])),
        // One can go on at any time.
        ...record.conversations().flatMap((conversation): FolderFile["of"] => (names({ files: filesIn(conversation) }) ? [{ kind: "conversation", ...refOf(conversation), isOpen: true }] : [])),
      ],
      ...(record.messages().some(names) ? { unsorted: true } : {}),
    };
  };
  try {
    return { files: record.folder().map(({ id, ...file }) => ({ ...file, path: `${COPIES_FOLDER}/${file.name}`, ...(id === undefined ? { of: [] } : partsWith(id)) })) };
  } catch (error) {
    return { files: [], problem: `The files cannot be read: ${error instanceof Error ? error.message : String(error)}` };
  }
}
