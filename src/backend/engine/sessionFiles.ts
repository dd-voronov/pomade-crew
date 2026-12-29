// The files on their way to an engine with the Owner's words: they come in parts, are held in memory until their words
// come, and go in the engine's own forms.

import type { JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";

import type { EngineFiles, EnginePictureType } from "../../engine/contract.ts";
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

export type SentFile = { name: string; bytes: Buffer };
export type SessionFiles = {
  part: (part: Pick<SessionFilePartRequest, "id" | "at" | "data">) => void;
  /**
   * The files as the engine takes them. They stay until `drop`, for a send that was refused. `mate`: they are for the
   * Group Leader, which can open none attached, so a text goes with its words.
   */
  of: (files: readonly SessionFile[], mate?: boolean) => EngineFiles;
  /** The same files as they are. */
  whole: (files: readonly SessionFile[]) => SentFile[];
  drop: (files: readonly SessionFile[]) => void;
};

/** By its first bytes: a name says nothing certain. */
export function pictureType(bytes: Buffer): EnginePictureType | undefined {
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

/** What a file is by its bytes, for an agent that is to read it. */
export function fileKind(bytes: Buffer): { kind: "picture"; type: EnginePictureType } | { kind: "text"; text: string } | { kind: "file" } {
  const type = bytes.length <= PICTURE_BYTES ? pictureType(bytes) : undefined;
  if (type) return { kind: "picture", type };
  const text = textOf(bytes);
  return text === undefined ? { kind: "file" } : { kind: "text", text };
}

/** The files in the engine's own forms. `mate`: as in `SessionFiles.of`. */
export function engineFilesOf(files: readonly SentFile[], mate = false): EngineFiles {
  const images: NonNullable<EngineFiles["images"]> = [];
  const texts: NonNullable<EngineFiles["files"]> = [];
  const attachedFiles: NonNullable<EngineFiles["attachedFiles"]> = [];
  for (const { name, bytes } of files) {
    const is = fileKind(bytes);
    if (is.kind === "picture") images.push({ mimeType: is.type, data: bytes.toString("base64"), name });
    else if (is.kind === "text" && mate && texts.length < TEXTS) texts.push({ name: name.slice(0, NAME_CHARS), text: is.text });
    else attachedFiles.push({ name, data: bytes.toString("base64") });
  }
  return { ...(images.length > 0 ? { images } : {}), ...(texts.length > 0 ? { files: texts } : {}), ...(attachedFiles.length > 0 ? { attachedFiles } : {}) };
}

/** A part of a file, as a call brings it. */
export function filePartOf(params: JsonValue): Pick<SessionFilePartRequest, "id" | "at" | "data"> {
  const { id, at, data } = typeof params === "object" && params !== null && !Array.isArray(params) ? params : {};
  if (typeof id !== "string" || id === "" || typeof at !== "number" || typeof data !== "string" || data === "") throw new HostError("invalid-params", "A part of a file has an `id`, an `at` and its `data`.");
  return { id, at, data };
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
  const whole = (files: readonly SessionFile[]): SentFile[] =>
    files.map(({ id, name }) => {
      const file = held.get(id);
      if (!file) throw new HostError("invalid-params", `${name} did not arrive whole. Send it again.`);
      return { name, bytes: Buffer.concat(file.parts) };
    });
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
    whole,
    of: (files, mate = false) => engineFilesOf(whole(files), mate),
    drop(files) {
      for (const { id } of files) held.delete(id);
    },
  };
}
