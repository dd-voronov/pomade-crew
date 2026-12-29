// The files chosen for a session's box or the First Mate's: what cannot go is refused at once, and the rest goes to Crew's backend in parts,
// since a connection carries no message as large as a file may be.

import type { HostClient } from "pomade-kit/sdk";

import { FILE_BYTES, FILE_PART_BYTES, type SessionFile, type SessionFilePartRequest, type SessionKey } from "../../engine/sessionApi";
import { pictureAt } from "./parts";
import { sendPart } from "./sessionCalls";

/** `src`: it is a picture that can be shown. */
export type Chosen = { id: string; name: string; file: File; src?: string };

/** `at`: where in the file it begins. */
export type FilePart = Omit<SessionFilePartRequest, keyof SessionKey>;

const NAME_LONG = 120;
const MB = 1024 * 1024;

/** The names go with the files, and an engine takes no longer one; the ending stays. */
function nameFor({ name, type }: File): string {
  if (name === "") return type.startsWith("image/") ? `picture.${type.slice(6)}` : "file";
  if (name.length <= NAME_LONG) return name;
  const dot = name.lastIndexOf(".");
  const end = dot > 0 && name.length - dot <= 12 ? name.slice(dot) : "";
  return `${name.slice(0, NAME_LONG - end.length - 1)}…${end}`;
}

/** What of `files` can go beside those already chosen, and why another cannot. */
export async function choose(held: readonly Chosen[], files: readonly File[]): Promise<{ taken: Chosen[]; refusal?: string }> {
  const taken: Chosen[] = [];
  let refusal: string | undefined;
  let bytes = held.reduce((sum, { file }) => sum + file.size, 0);
  for (const file of files) {
    const name = nameFor(file);
    if (file.size > FILE_BYTES) refusal = `${name} is larger than ${FILE_BYTES / MB} MB.`;
    else if (bytes + file.size > FILE_BYTES) refusal = `${name} does not fit: one message takes ${FILE_BYTES / MB} MB of files.`;
    else if (!(await isReadable(file))) refusal = `${name} is empty, or it is a folder.`;
    else {
      bytes += file.size;
      taken.push({ id: crypto.randomUUID(), name, file, ...(await shown(file)) });
    }
  }
  return { taken, ...(refusal === undefined ? {} : { refusal }) };
}

const isReadable = (file: File): Promise<boolean> =>
  file.slice(0, 1).arrayBuffer().then(
    ({ byteLength }) => byteLength > 0,
    () => false,
  );

async function shown(file: File): Promise<{ src?: string }> {
  if (!file.type.startsWith("image/")) return {};
  const src = URL.createObjectURL(file);
  if (await pictureAt(src)) return { src };
  URL.revokeObjectURL(src);
  return {};
}

export const letGo = ({ src }: Chosen): void => {
  if (src !== undefined) URL.revokeObjectURL(src);
};

const base64 = (part: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).replace(/^[^,]*,/, ""));
    reader.onerror = () => reject(reader.error ?? new Error("the file was not read"));
    reader.readAsDataURL(part);
  });

/** Hands the files over by `send`, one part after the other. Rejects when one cannot be read or was not taken. */
export async function handOverBy(send: (part: FilePart) => Promise<unknown>, chosen: readonly Chosen[]): Promise<SessionFile[]> {
  for (const { id, file } of chosen)
    for (let at = 0; at < file.size; at += FILE_PART_BYTES) await send({ id, at, data: await base64(file.slice(at, at + FILE_PART_BYTES)) });
  return chosen.map(({ id, name }) => ({ id, name }));
}

/** The same, to a session. */
export const handOver = (host: HostClient, key: SessionKey, chosen: readonly Chosen[]): Promise<SessionFile[]> => handOverBy((part) => sendPart(host, key, part), chosen);
