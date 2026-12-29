// The conversations at work: which message waits for its reply, and what a run is told to find one. A conversation knows
// of nothing beyond itself but what the Owner mentions in it by number, and the requests it is bound to.

import type { GroupList } from "../../groups/api.ts";
import { realOf } from "../engine/readOnlyFolders.ts";
import type { Answerer } from "./answer.ts";
import type { Knowledge } from "./knows.ts";
import { lookedUp, type Mention, mentionsIn, sameNumber, talksText } from "./mentions.ts";
import type { Requests } from "./record.ts";
import { type Conversation, filesIn, isUnanswered, type Talk } from "./shapes.ts";

/** Of the messages before the one that is answered. */
const BEFORE_MAX = 30_000;
const MENTIONED_MAX = 12_000;

export type Talks = {
  /** What waits longest: a message, or without one the Owner's wish for a draft. */
  next: () => { conversation: Conversation; talk?: Talk } | undefined;
  /** Why no run is possible now; undefined once it is answered. */
  answer: (what: { conversation: Conversation; talk?: Talk }, signal: AbortSignal) => Promise<string | undefined>;
};

export type TalksOptions = { record: Requests; answerer: Answerer; groups: () => Promise<GroupList>; knows: (groups: GroupList) => Promise<Knowledge> };

export function talksOf({ record, answerer, groups, knows }: TalksOptions): Talks {
  const mentionedIn = ({ id, message, talks, ...own }: Conversation): string => {
    // Those that were written in it, the one it was before, and those of the same message.
    const bound = record.requests().filter(({ from, became, message: other }) => from?.id === id || became?.id === id || (message !== undefined && other === message));
    const all = [...mentionsIn(...talks.map(({ text }) => text).reverse()).filter((mention) => !sameNumber(mention, "conversation", own)), ...bound.map(({ number }): Mention => ({ kind: "request", number }))];
    return lookedUp(record, all.filter((mention, at) => all.findIndex((each) => sameNumber(each, mention.kind, mention)) === at), MENTIONED_MAX);
  };
  return {
    next() {
      const waiting = record.conversations().flatMap((conversation) => {
        const talk = conversation.talks.find(isUnanswered);
        return talk ? [{ conversation, talk }] : [];
      });
      const [first] = waiting.sort((a, b) => a.talk.at - b.talk.at);
      const drafting = record.conversations().find(({ wantsDraft }) => wantsDraft);
      return first ?? (drafting && { conversation: drafting });
    },
    async answer({ conversation, talk }, signal) {
      const { id, talks, title, draft } = conversation;
      const before = talk ? talks.slice(0, talks.indexOf(talk)) : talks;
      const list = await groups();
      const known = await knows(list);
      const replyBefore = before.at(-1)?.reply;
      const group = known.groups.find((each) => each.id === draft?.group)?.name;
      const end = await answerer.answer(
        {
          words: talk?.text,
          files: [...before, ...(talk ? [talk] : [])].flatMap((each) =>
            filesIn({ talks: [each] }).map((file) => {
              const path = record.copies.pathOf(file);
              return { name: file.name, kind: file.kind, path: path === undefined ? undefined : realOf(path), isNew: each === talk };
            }),
          ),
          changes: talk?.changes ?? [],
          knows: known,
          before: talksText(before, BEFORE_MAX),
          ...(replyBefore === undefined ? {} : { replyBefore }),
          mentioned: mentionedIn(conversation),
          ...(draft && draft.text !== "" ? { draft: { text: draft.text, ...(group === undefined ? {} : { group }) } } : {}),
          isNew: title === undefined,
          groups: list.groups,
        },
        signal,
      );
      if (!end.ok) return end.why;
      if (signal.aborted) return undefined;
      if (talk) record.answered(id, talk.id, end.answer);
      // One it could not write is the Owner's to write.
      else record.drafted(id, end.answer.draft ?? { text: "" }, end.answer.costUsd);
      return undefined;
    },
  };
}
