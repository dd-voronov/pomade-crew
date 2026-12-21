// The agent that wrote each card. A list's rows do not carry it (`CardRow`), so the card is read for it, once
// a revision.

import type { HostClient } from "pomade-kit/sdk";
import { useEffect, useRef, useState } from "react";

import type { CardRow } from "../../cards/api";
import { readCard } from "../core/backend";

type OkRow = Extract<CardRow, { status: "ok" }>;

export const writerKey = (row: Pick<OkRow, "path" | "revision">): string => `${row.path}@${row.revision}`;

/** `writerKey` → the name, for the rows shown now; a name comes in as its card is read. */
export function useWriters(host: HostClient, projectId: string, rows: OkRow[]): ReadonlyMap<string, string> {
  const [writers, setWriters] = useState<ReadonlyMap<string, string>>(new Map());
  const asked = useRef(new Set<string>());
  useEffect(() => {
    for (const row of rows) {
      const key = writerKey(row);
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      readCard(host, projectId, row.cardId).then(
        (read) => {
          if (read.status === "ok") setWriters((old) => new Map(old).set(key, read.saved.card.meta));
        },
        () => asked.current.delete(key),
      );
    }
  }, [host, projectId, rows]);
  return writers;
}
