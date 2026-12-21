
/** "2 pictures: a.png, b.png", for a receipt or a thread line. */
export function attachmentWords(refs: readonly { name: string }[]): string {
  const names = refs.map((ref) => ref.name).join(", ");
  return `${refs.length === 1 ? "1 picture" : `${refs.length} pictures`}: ${names}`;
}


/** Strips ASCII control characters from a path for safe single-line model text. */
export function stripControlChars(value: string): string {
  return Array.from(value)
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code >= 0x20 && code !== 0x7f;
    })
    .join("");
}


/** "24 KB", "1.5 MB", "2.3 GB": a file's size as the chip says it. */
export function fileSizeWords(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

import type { AttachmentRef as CrewAttachmentRef } from "../../local/shared/attachments.ts";
export type AttachmentRef = CrewAttachmentRef;

