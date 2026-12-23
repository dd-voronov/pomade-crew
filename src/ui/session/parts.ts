// What a line opens to, read once for as long as its view is there: the whole answer of a call, and the pictures.

import type { HostClient } from "pomade-kit/sdk";
import { useEffect, useState } from "react";

import type { SessionKey, SessionResult } from "../../engine/sessionApi";
import { readPicture, readResult } from "./sessionCalls";

/** `ratio` is its width to its height. */
export type Picture = { src: string; ratio: number };

/** Null: it is not there any more, or cannot be shown. */
export type Parts = { result: Part<SessionResult | null>; picture: Part<Picture | null> };
export type Part<Value> = { known: Map<string, Value>; read: (ref: string) => Promise<Value> };

export function part<Value>(load: (ref: string) => Promise<Value>, otherwise: Value): Part<Value> {
  const known = new Map<string, Value>();
  const asked = new Map<string, Promise<Value>>();
  return {
    known,
    read(ref) {
      const before = asked.get(ref);
      if (before) return before;
      const value = load(ref).then(
        (found) => {
          known.set(ref, found);
          return found;
        },
        (error: unknown) => {
          // Asked again when it is opened again.
          asked.delete(ref);
          console.error("Crew: a part of a session was not read", error);
          return otherwise;
        },
      );
      asked.set(ref, value);
      return value;
    },
  };
}

/** The picture at an address, once its size is known. */
export async function pictureAt(src: string): Promise<Picture | null> {
  const image = new Image();
  image.src = src;
  const there = await image.decode().then(
    () => true,
    () => false,
  );
  return there && image.naturalHeight > 0 ? { src, ratio: image.naturalWidth / image.naturalHeight } : null;
}

export const partsOf = (host: HostClient, key: SessionKey): Parts => ({
  result: part((ref) => readResult(host, key, ref), null),
  picture: part(async (ref) => {
    const found = await readPicture(host, key, ref);
    return found && pictureAt(`data:${found.type};base64,${found.data}`);
  }, null),
});

/** Undefined while it is on its way, or not wanted. */
export function usePart<Value>({ known, read }: Part<Value>, ref: string | undefined): Value | undefined {
  const [found, setFound] = useState<{ ref: string; value: Value }>();
  useEffect(() => {
    if (ref === undefined || known.has(ref)) return;
    let current = true;
    void read(ref).then((value) => {
      if (current) setFound({ ref, value });
    });
    return () => {
      current = false;
    };
  }, [known, read, ref]);
  if (ref === undefined) return undefined;
  return known.has(ref) ? known.get(ref) : found?.ref === ref ? found.value : undefined;
}
