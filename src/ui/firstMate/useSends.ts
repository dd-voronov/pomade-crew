// The Owner's message to the First Mate: what is written and the files that go with it, and those that are on their way.
// The field is free again at once. What was refused comes back into it, before what was written meanwhile.

import type { HostClient } from "pomade-kit/sdk";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { FirstMateAnswer } from "../../firstMate/api";
import { type Chosen, choose, handOverBy, letGo } from "../session/chosenFiles";
import { sendMessage, sendPart } from "./calls";
import { givenBack } from "./standing";

/** `message`: its id, once the backend has it. */
export type Outgoing = { key: string; at: number; text: string; files: readonly Chosen[]; conversation?: string; message?: string };
export type Message = { text: string; files: readonly Chosen[] };

const NOT_HANDED = "A file could not be handed over. The message is back in the field.";
/** What was sent and never showed in what is read is not waited for any longer. */
const SHOWS_WITHIN_MS = 15_000;

export function useSends(host: HostClient, data: FirstMateAnswer, news: { onDone: (message: string) => void; onRefused: (reason: string) => void }) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<readonly Chosen[]>([]);
  const [outgoing, setOutgoing] = useState<readonly Outgoing[]>([]);
  const held = useRef(files);
  /** The last message, whose files can still come back with its words. */
  const last = useRef<{ message: string; files: readonly Chosen[] }>(undefined);
  const chain = useRef(Promise.resolve());
  const heard = useRef(news);
  useEffect(() => {
    heard.current = news;
  });

  const keepFiles = useCallback((next: readonly Chosen[]) => setFiles((held.current = next)), []);
  const add = useCallback(
    async (list: readonly File[]): Promise<string | undefined> => {
      const { taken, refusal } = await choose(held.current, list);
      keepFiles([...held.current, ...taken]);
      return refusal;
    },
    [keepFiles],
  );
  const takeAway = useCallback(
    (id: string) => {
      held.current.filter((each) => each.id === id).forEach(letGo);
      keepFiles(held.current.filter((each) => each.id !== id));
    },
    [keepFiles],
  );

  const send = useCallback(
    (words: string, conversation: string | undefined) => {
      const mine: Outgoing = { key: crypto.randomUUID(), at: Date.now(), text: words.trim(), files: held.current, ...(conversation === undefined ? {} : { conversation }) };
      setText("");
      keepFiles([]);
      setOutgoing((all) => [...all, mine]);
      const drop = () => setOutgoing((all) => all.filter(({ key }) => key !== mine.key));
      // One after the other, so that they arrive as they were written.
      chain.current = chain.current.then(async () => {
        const answer = await handOverBy((part) => sendPart(host, part), mine.files).then(
          (handed) => sendMessage(host, { text: mine.text, ...(conversation === undefined ? {} : { conversation }), ...(handed.length > 0 ? { files: handed } : {}) }),
          (error: unknown) => {
            console.error("Crew: a file for the First Mate was not handed over", error);
            return { status: "refused" as const, reason: NOT_HANDED };
          },
        );
        if (answer.status === "refused") {
          drop();
          setText((now) => givenBack(mine.text, now));
          keepFiles([...mine.files, ...held.current]);
          heard.current.onRefused(answer.reason);
          return;
        }
        last.current?.files.forEach(letGo);
        last.current = { message: answer.message, files: mine.files };
        setOutgoing((all) => all.map((each) => (each.key === mine.key ? { ...each, message: answer.message } : each)));
        setTimeout(drop, SHOWS_WITHIN_MS);
        heard.current.onDone(answer.message);
      });
    },
    [host, keepFiles],
  );

  /** Puts the words of what was called back into the field, if it is empty, with their files as far as they are still held. */
  const giveBack = useCallback(
    (words: string, message: string | undefined) => {
      setText((now) => (now.trim() === "" ? words : now));
      if (message === undefined || last.current?.message !== message || held.current.length > 0) return;
      // A file goes over the wire under its own id, once.
      keepFiles(last.current.files.map((each) => ({ ...each, id: crypto.randomUUID() })));
      last.current = undefined;
    },
    [keepFiles],
  );

  // Once it was seen in what is read it is told by that alone; what it became may leave the lists again.
  const shows = useMemo(() => {
    const known = new Set([...data.sorting.map(({ id }) => id), ...data.requests.map(({ message }) => message), ...data.conversations.map(({ message }) => message)]);
    return ({ message, conversation }: Outgoing): boolean => conversation === undefined && message !== undefined && known.has(message);
  }, [data]);
  useEffect(() => {
    if (outgoing.some(shows)) setOutgoing((all) => all.filter((each) => !shows(each)));
  }, [outgoing, shows]);
  const onTheWay = outgoing.filter((each) => !shows(each));
  return { text, setText, files, add, takeAway, send, giveBack, onTheWay };
}
