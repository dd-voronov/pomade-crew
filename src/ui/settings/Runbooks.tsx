import type { HostClient, JsonValue } from "pomade-kit/sdk";
import { type ReactElement, type ReactNode, useId, useState } from "react";

import type { LockedRunbook, OwnRunbook } from "../../engine/runbooks";
import { Button } from "../core/Button";
import { Tip } from "../core/Tip";
import crew from "./Crewmates.module.css";
import styles from "./Runbooks.module.css";
import page from "./SettingsPage.module.css";
import { useRunbooks } from "./useRunbooks";

/** The files of a workspace that lie in no project. */
const WORKSPACE = "__workspace__";

/** The guidance the crew follows, one choice for all groups. */
export function Runbooks({ host }: { host: HostClient }): ReactElement | null {
  const { lists, ask } = useRunbooks(host);
  /** What a press did not do. */
  const [failed, setFailed] = useState<string>();
  if (lists === undefined) return null;
  if (lists === null) return <p className={crew.hint}>The runbooks show here once the crew has started.</p>;

  const press = (what: string, act: Promise<unknown>) => {
    setFailed(undefined);
    act.catch((error: unknown) => {
      console.error(`Crew: ${what}`, error);
      setFailed(`${what}: ${error instanceof Error ? error.message : String(error)}`);
    });
  };
  const pathOf = (answer: JsonValue): string => (answer as { path: string }).path;
  const view = (id: string, name: string) => press(`${name} did not open`, ask("text", { id }).then((answer) => host.tabs.openFile({ path: pathOf(answer), projectId: WORKSPACE })));
  const turn = (id: string, name: string, on: boolean) => press(`${name} was not turned ${on ? "on" : "off"}`, ask("set", { id, on }));

  const row = (book: OwnRunbook | LockedRunbook) => {
    const { id, name, description } = book;
    const locked = "locked" in book ? book.locked : undefined;
    const error = "error" in book ? book.error : undefined;
    const hasText = "hasText" in book ? book.hasText : error === undefined;
    const isOn = "on" in book && book.on;
    const why = locked ?? error;
    return (
      <div key={id} className={styles.book} data-locked={why === undefined ? undefined : ""}>
        <div>
          <b>{name}</b>
          <p className={styles.about}>{error === undefined ? description : <span className={styles.bad}>{error}</span>}</p>
        </div>
        {hasText && (
          <Button size="small" name={`View ${name}`} hint="Read its text" onPress={() => view(id, name)}>
            View
          </Button>
        )}
        {why === undefined ? (
          <button type="button" role="switch" className={styles.switch} aria-label={name} aria-checked={isOn} onClick={() => turn(id, name, !isOn)} />
        ) : (
          <Tip words={why}>{(describedBy) => <button type="button" role="switch" className={styles.switch} aria-label={name} aria-checked={false} aria-disabled="true" aria-describedby={describedBy} />}</Tip>
        )}
      </div>
    );
  };
  const countOn = (books: readonly { on: boolean }[]): string => `${books.filter(({ on }) => on).length} of ${books.length} on`;
  const { builtIn, notYet, own } = lists;
  return (
    <>
      {failed !== undefined && (
        <p role="alert" className={styles.failed}>
          {failed}
        </p>
      )}
      <Section title="Built in" count={countOn(builtIn)} hint="Guidance the first mates and crewmates follow. A change reaches crewmates that start after it.">
        {builtIn.map(row)}
      </Section>
      <Section title="Not in Crew yet" count={String(notYet.length)}>
        {notYet.map(row)}
      </Section>
      <Section title="Yours" count={own.length === 0 ? undefined : countOn(own)}>
        {own.map(row)}
        <div className={styles.folder}>
          <div>
            {own.length === 0 && "No runbooks of your own"}
            <div className={styles.example}>Ask a first mate, for example: “Copy Testing rules and always test on a phone.”</div>
          </div>
          <Button size="small" onPress={() => press("The folder did not open", ask("folder").then((answer) => host.files.reveal({ path: pathOf(answer), projectId: WORKSPACE })))}>
            Open folder
          </Button>
        </div>
      </Section>
    </>
  );
}

function Section({ title, count, hint, children }: { title: string; count?: string | undefined; hint?: string; children: ReactNode }): ReactElement {
  const heading = useId();
  return (
    <section className={page.setting} aria-labelledby={heading}>
      <h2>
        <span id={heading}>{title}</span>
        {count !== undefined && <span className={styles.count}>{count}</span>}
      </h2>
      {hint !== undefined && <p className={crew.hint}>{hint}</p>}
      <div className={crew.block}>{children}</div>
    </section>
  );
}
