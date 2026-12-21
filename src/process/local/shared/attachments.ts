// Crew's stand-in for the picture reference type of upstream `src/shared/attachments.ts`, which
// upstream derives from a zod schema.

export type AttachmentRef = {
  id: string;
  kind: "image";
  name: string;
  mimeType: "image/png" | "image/jpeg" | "image/gif" | "image/webp";
  bytes: number;
  sha256: string;
  file: string;
};
