import { attachmentPath } from "@core/attachments";
import type { AppDatabase } from "@core/storage/db";
import { choicePictures } from "@core/storage/sentPictureRead";
import { attachmentsOf } from "@core/storage/cardThreadRows";

const LINE =
  "SELECT attachments_json, files_json FROM card_messages WHERE card_id = ? AND id = ? AND who = 'captain'";
const CHOICE =
  "SELECT payload_json FROM card_observations WHERE card_id = ? AND kind = 'action' AND actor = 'captain' ORDER BY seq DESC LIMIT 1";

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((each): each is string => typeof each === "string") : [];

/** The list a record's text holds; none when it cannot be read. */
function listed(json: string | null): unknown[] {
  try {
    const value: unknown = JSON.parse(json ?? "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/**
 * Where the copies lie of what the captain sent under a card, in that line of its thread or, without one, with the
 * press that answered it: the pictures first, then the files, each kind in its order. Which of them are still there is
 * not looked at.
 */
export function sentCopies(db: AppDatabase, cardId: string, line?: number): string[] {
  if (line !== undefined) {
    const row = db.prepare(LINE).get(cardId, line) as
      | { attachments_json: string | null; files_json: string | null }
      | undefined;
    if (!row) return [];
    const files = listed(row.files_json).map((file) => (file as { path?: unknown } | null)?.path);
    return [...attachmentsOf(row).map(attachmentPath), ...strings(files)];
  }
  const row = db.prepare(CHOICE).get(cardId) as { payload_json: string } | undefined;
  if (!row) return [];
  const { carried } = JSON.parse(row.payload_json) as { carried?: { sentPaths?: unknown } };
  return [...choicePictures(row.payload_json).map(attachmentPath), ...strings(carried?.sentPaths)];
}
