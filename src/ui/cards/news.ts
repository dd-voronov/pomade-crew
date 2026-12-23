// What a card of the crew's own sessions says beside what it asks, in the words of the strip under its head and of its row.

import type { CardNews } from "../../cards/api";
import { shortTime } from "../core/time";

/** `acts`: it waits for the Owner's press, `changed`: it is another than they saw, `quiet`: nothing to do. */
export type NewsTone = "acts" | "changed" | "quiet";
export type NewsLook = {
  tone: NewsTone;
  /** In a row of the list. */
  word: string;
  lead: string;
  text: string;
};

const WAITS = { continue: "Waits for Continue", check: "Waits for a check", turn: "Waits for its turn", other: "Waits to merge" };

function changedParts({ added, removed }: { added: number; removed: number }): string {
  const parts = [...(added > 0 ? [`${added} ${added === 1 ? "part" : "parts"} new`] : []), ...(removed > 0 ? [`${removed} ${added > 0 ? "" : removed === 1 ? "part " : "parts "}removed`] : [])];
  return parts.length === 0 ? "Its buttons or facts are new." : `${parts.join(", ")}.`;
}

const when = (at: number, now: number): string => {
  const time = shortTime(at, now);
  return time.includes(":") ? `at ${time}` : time === "Yesterday" ? "yesterday" : `on ${time}`;
};

export function newsLook(news: CardNews, now: number): NewsLook {
  switch (news.is) {
    case "ended":
      return { tone: "quiet", word: "Ended", lead: "Ended.", text: news.why };
    case "changed":
      return news.rewritten
        ? { tone: "changed", word: "Rewritten", lead: `Rewritten ${when(news.at, now)}.`, text: "Most of it is new." }
        : { tone: "changed", word: "Changed", lead: `Changed ${when(news.at, now)}.`, text: changedParts(news) };
    case "waits":
      return { tone: news.for === "continue" ? "acts" : "quiet", word: WAITS[news.for], lead: news.what === "answer" ? "Your answer waits." : "The merge waits.", text: news.reason };
  }
}

/** An answer that goes on only once the Owner presses Continue. */
export const waitsForContinue = (news: CardNews | null | undefined): boolean => news?.is === "waits" && news.for === "continue";

/** The body with each tag that starts at one of `marks` named as new. */
export function withMarks(body: string, marks: readonly number[]): string {
  let marked = body;
  for (const at of [...marks].sort((a, b) => b - a)) {
    const [, tag] = /^(<[a-z][a-z\d-]*)[\s/>]/i.exec(marked.slice(at, at + 40)) ?? [];
    if (tag !== undefined) marked = `${marked.slice(0, at + tag.length)} data-crew-new${marked.slice(at + tag.length)}`;
  }
  return marked;
}
