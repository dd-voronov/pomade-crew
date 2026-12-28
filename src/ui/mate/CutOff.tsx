// The bar after a restart of Pomade: who was cut off, and "Continue all". Of sessions of Crew's own it also lists who
// waits, each with a Continue of its own.

import { type ReactElement, useState } from "react";

import { withoutCodeMarks } from "../../cards/codeMarks";
import { Button } from "../core/Button";
import { ChevronIcon } from "../core/icons";
import styles from "./CutOff.module.css";
import { Face, StateWords } from "./Face";
import type { Crewmate } from "./useCrew";

export type CutOffWords = { who: string; what: string };

const count = (crewmates: number): string => (crewmates === 1 ? "1 crewmate" : `${crewmates} crewmates`);

/** Who was cut off; undefined for nobody. */
export function cutOffWords(crewmates: number, mate: boolean): CutOffWords | undefined {
  if (crewmates === 0 && !mate) return undefined;
  const crew = count(crewmates);
  const who = crewmates === 0 ? "The Group Leader was" : mate ? `${crew} and the Group Leader were` : `${crew} ${crewmates === 1 ? "was" : "were"}`;
  return {
    who: `${who} cut off when Pomade quit.`,
    what: crewmates === 0 ? "Its conversation is kept. It first checks what it already did." : "Their work is kept. Each one first checks what it already did. Those you paused or stopped stay so.",
  };
}

/** The same of sessions of Crew's own, which wait until they are sent on. */
export function waitingWords(crewmates: number, mate: boolean): CutOffWords | undefined {
  if (crewmates === 0 && !mate) return undefined;
  const who = crewmates === 0 ? "the Group Leader waits" : mate ? `${count(crewmates)} and the Group Leader wait` : `${count(crewmates)} ${crewmates === 1 ? "waits" : "wait"}`;
  return { who: `Pomade was closed: ${who}`, what: crewmates === 0 ? "Its conversation is kept. It first checks what it already did." : "Their work is kept. Each one first checks what it already did." };
}

export type CutOffProps = {
  words: CutOffWords;
  onContinue: () => Promise<string | undefined>;
  /** The crew, those that wait among them, when each can be sent on by itself. */
  crewmates?: readonly Crewmate[] | undefined;
  onContinueOne?: (crewmate: Crewmate) => Promise<string | undefined>;
  /** In the side panel of one project. */
  tight?: boolean;
};

export function CutOff({ words, onContinue, crewmates = [], onContinueOne, tight }: CutOffProps): ReactElement {
  const [refusal, setRefusal] = useState<string>();
  /** What was pressed and has not answered: a task's id, or "all". */
  const [busy, setBusy] = useState<string>();
  const [open, setOpen] = useState(false);
  /** Whoever waited since the bar came: one that went on stays in its place. */
  const [listed, setListed] = useState<ReadonlySet<string>>(new Set());
  const news = crewmates.filter(({ state, task }) => state === "cut-off" && !listed.has(task.id));
  if (news.length > 0) setListed(new Set([...listed, ...news.map(({ task }) => task.id)]));
  const run = (what: string, work: () => Promise<string | undefined>) => {
    setBusy(what);
    void work().then((said) => {
      setBusy(undefined);
      setRefusal(said);
    });
  };
  const lists = onContinueOne !== undefined && listed.size > 0;
  return (
    <section className={styles.bar} data-lists={lists || undefined} data-tight={tight || undefined} aria-label="Cut off">
      <div>
        {words.who}
        <small role={refusal === undefined ? undefined : "alert"}>{refusal ?? words.what}</small>
      </div>
      <span className={styles.buttons}>
        {lists && (
          <Button look="ghost" expands={{ id: "cut-off", open }} onPress={() => setOpen(!open)}>
            One by one
            <span className={styles.fold} data-open={open || undefined}>
              <ChevronIcon />
            </span>
          </Button>
        )}
        <Button look="primary" onPress={busy === undefined ? () => run("all", onContinue) : undefined}>
          Continue all
        </Button>
      </span>
      {lists && open && (
        <ul id="cut-off" className={styles.rows}>
          {crewmates
            .filter(({ task }) => listed.has(task.id))
            .map((crewmate) => {
              const { task, project, state, now } = crewmate;
              const title = withoutCodeMarks(task.title);
              return (
                <li key={task.id}>
                  <Face state={state} project={project} />
                  <div>
                    <b title={title}>{title}</b>
                    <span className={styles.now}>{[...(tight ? [] : [project.name]), now.replace(/^Cut off · /, "was at: ")].join(" · ")}</span>
                  </div>
                  {state === "cut-off" ? (
                    <Button size="small" name={`Continue ${title}`} onPress={busy === undefined ? () => run(task.id, () => onContinueOne(crewmate)) : undefined}>
                      Continue
                    </Button>
                  ) : (
                    <span className={styles.going}>
                      <StateWords state={state} />
                    </span>
                  )}
                </li>
              );
            })}
        </ul>
      )}
    </section>
  );
}
