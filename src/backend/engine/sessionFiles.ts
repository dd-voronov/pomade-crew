// The files on their way to an engine with the Owner's words: they come in parts, are held in memory until their words
// come, and go in the engine's own forms.

import type { JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";

import { FILE_BYTES, type SessionFile, type SessionFilePartRequest } from "../../engine/sessionApi.ts";

/** Files whose words did not come are dropped after this long. */
const HELD_MS = 10 * 60_000;
/** Of all files that wait, in bytes: two whole messages. */
const HELD_BYTES = 2 * FILE_BYTES;
/** The largest picture the engine shows a model, in bytes. */
const PICTURE_BYTES = 5 * 1024 * 1024;

/** The texts the engine takes in one message, each no larger than this; its name no longer than that. */
const TEXTS = 4;
const TEXT_BYTES = 5 * 1024 * 1024;
const NAME_CHARS = 120;

/** `files`: texts whose words stand in the message. */
export type EngineFiles = { images?: { mimeType: string; data: string; name: string }[]; files?: { name: string; text: string }[]; attachedFiles?: { name: string; data: string }[] };
export type SessionFiles = {
  part: (part: Pick<SessionFilePartRequest, "id" | "at" | "data">) => void;
  /**
   * The files as the engine takes them. They stay until `drop`, for a send that was refused. `mate`: they are for the
   * Group Leader, which can open none attached, so a text goes with its words.
   */
  of: (files: readonly SessionFile[], mate?: boolean) => EngineFiles;
  drop: (files: readonly SessionFile[]) => void;
};

/** By its first bytes: a name says nothing certain. */
function pictureType(bytes: Buffer): string | undefined {
  const starts = (text: string, at = 0): boolean => bytes.toString("latin1", at, at + text.length) === text;
  if (starts("\x89PNG\r\n\x1a\n")) return "image/png";
  if (starts("\xff\xd8\xff")) return "image/jpeg";
  if (starts("GIF87a") || starts("GIF89a")) return "image/gif";
  return starts("RIFF") && starts("WEBP", 8) ? "image/webp" : undefined;
}

function textOf(bytes: Buffer): string | undefined {
  if (bytes.length === 0 || bytes.length > TEXT_BYTES || bytes.includes(0)) return undefined;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

/** The `files` of a call, which were handed over before it. */
export function sessionFilesOf(files: JsonValue = []): SessionFile[] {
  if (!Array.isArray(files)) throw unread();
  return files.map((each) => {
    const { id, name } = typeof each === "object" && each !== null && !Array.isArray(each) ? each : {};
    if (typeof id !== "string" || id === "" || typeof name !== "string" || name === "") throw unread();
    return { id, name };
  });
}
const unread = (): HostError => new HostError("invalid-params", "Each of `files` has an `id` and a `name`.");

export function sessionFiles(now: () => number = Date.now): SessionFiles {
  const held = new Map<string, { at: number; bytes: number; parts: Buffer[] }>();
  const forget = (): void => {
    for (const [id, { at }] of held) if (now() - at > HELD_MS) held.delete(id);
  };
  return {
    part({ id, at, data }) {
      forget();
      // One sent again starts over.
      if (at === 0) held.delete(id);
      const file = held.get(id) ?? { at: now(), bytes: 0, parts: [] };
      if (file.bytes !== at) throw new HostError("invalid-params", "The parts of a file come in order.");
      const bytes = Buffer.from(data, "base64");
      const all = [...held.values()].reduce((sum, each) => sum + each.bytes, bytes.length);
      if (at + bytes.length > FILE_BYTES || all > HELD_BYTES) throw new HostError("invalid-params", "These files are larger than one message takes.");
      held.set(id, { at: now(), bytes: at + bytes.length, parts: [...file.parts, bytes] });
    },
    of(files, mate = false) {
      const images: NonNullable<EngineFiles["images"]> = [];
      const texts: NonNullable<EngineFiles["files"]> = [];
      const attachedFiles: NonNullable<EngineFiles["attachedFiles"]> = [];
      for (const { id, name } of files) {
        const file = held.get(id);
        if (!file) throw new HostError("invalid-params", `${name} did not arrive whole. Send it again.`);
        const bytes = Buffer.concat(file.parts);
        const mimeType = bytes.length <= PICTURE_BYTES ? pictureType(bytes) : undefined;
        const data = bytes.toString("base64");
        const text = mate && !mimeType && texts.length < TEXTS ? textOf(bytes) : undefined;
        if (mimeType) images.push({ mimeType, data, name });
        else if (text !== undefined) texts.push({ name: name.slice(0, NAME_CHARS), text });
        else attachedFiles.push({ name, data });
      }
      return { ...(images.length > 0 ? { images } : {}), ...(texts.length > 0 ? { files: texts } : {}), ...(attachedFiles.length > 0 ? { attachedFiles } : {}) };
    },
    drop(files) {
      for (const { id } of files) held.delete(id);
    },
  };
}
