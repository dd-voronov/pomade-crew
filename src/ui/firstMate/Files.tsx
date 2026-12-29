// The popup of the files the Owner sent the First Mate: what lies in their folder, opened in Pomade or deleted from here.

import type { HostClient } from "pomade-kit/sdk";
import { Fragment, type ReactElement, useCallback, useState } from "react";

import { FIRST_MATE_CHANGED, type FolderFile } from "../../firstMate/api";
import { useLoaded } from "../core/backend";
import { Button } from "../core/Button";
import { fullTime, shortTime } from "../core/time";
import { useNow } from "../core/useNow";
import { sizeWords } from "../session/heldLines";
import { deleteFile, readFiles } from "./calls";
import styles from "./Files.module.css";
import { Sheet } from "./Middle";
import { NumberLink } from "./parts";
import parts from "./parts.module.css";
import { andNames, numberOf } from "./standing";

const EVENTS = [FIRST_MATE_CHANGED] as const;
const never = (): boolean => false;
/** The files of a workspace that lie in no project. */
const WORKSPACE = "__workspace__";

/** What would miss it; undefined when nothing does. */
function neededBy({ of, unsorted }: FolderFile): string | undefined {
  const needs = [...of.filter(({ isOpen }) => isOpen).map((each) => numberOf(each.kind, each)), ...(unsorted ? ["a message that waits"] : [])];
  if (needs.length === 0) return undefined;
  const words = `${andNames(needs)} still ${needs.length === 1 ? "needs" : "need"} it.`;
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

export function Files({ host, onClose }: { host: HostClient; onClose: () => void }): ReactElement {
  const now = useNow();
  const { loaded, reload } = useLoaded(host, useCallback(() => readFiles(host), [host]), never, undefined, EVENTS);
  /** The name of the one that a press on Delete asked about. */
  const [asked, setAsked] = useState<string>();
  const [busy, setBusy] = useState(false);
  /** What the last press did not do. */
  const [failed, setFailed] = useState<string>();
  const read = loaded.status === "ready" ? loaded.value : undefined;
  const open = ({ name, path }: FolderFile) => {
    setFailed(undefined);
    const at = { path, projectId: WORKSPACE };
    // Shown among the workspace's files first, so that the keyboard ends in its tab.
    void host.files
      .reveal(at)
      .catch((error: unknown) => console.error("Crew: a file was not shown in the tree", error))
      .then(() => host.tabs.openFile(at))
      .catch((error: unknown) => {
        console.error("Crew: a file did not open", error);
        setFailed(`${name} did not open: ${error instanceof Error ? error.message : String(error)}`);
      });
  };
  const remove = (name: string) => {
    setBusy(true);
    void deleteFile(host, name).then((answer) => {
      setBusy(false);
      setAsked(undefined);
      if (answer.status === "refused") setFailed(answer.reason);
      reload();
    });
  };
  const problem = failed ?? read?.problem;
  return (
    <Sheet name="Files" onClose={onClose} head={<h2>Files</h2>}>
      {problem !== undefined && (
        <p className={styles.failed} role="alert">
          {problem}
        </p>
      )}
      {read && read.files.length === 0 && read.problem === undefined && <p className={styles.nothing}>Files you send to the First Mate are kept here.</p>}
      {read && read.files.length > 0 && (
        <ul className={styles.files} aria-label="Files">
          {read.files.map((file) => {
            const { name, size, at, of } = file;
            const needed = neededBy(file);
            return (
              <li key={name}>
                <div className={styles.row}>
                  <span className={styles.words}>
                    <button type="button" className={styles.name} title={`Open ${name}`} onClick={() => open(file)}>
                      {name}
                    </button>
                    <span className={styles.meta}>
                      <span>{sizeWords(size)}</span>
                      <time dateTime={new Date(at).toISOString()} title={fullTime(at)}>
                        {shortTime(at, now)}
                      </time>
                      {of.length > 0 && (
                        <span className={styles.of}>
                          {of.map((each, index) => (
                            <Fragment key={each.id}>
                              {index > 0 && ", "}
                              <NumberLink kind={each.kind} number={each.number}>
                                {numberOf(each.kind, each)}
                              </NumberLink>
                            </Fragment>
                          ))}
                        </span>
                      )}
                    </span>
                  </span>
                  {asked !== name && (
                    <Button
                      size="small"
                      look="danger"
                      name={`Delete: ${name}`}
                      hint="Delete it for good"
                      onPress={
                        busy
                          ? undefined
                          : () => {
                              setFailed(undefined);
                              setAsked(name);
                            }
                      }
                    >
                      Delete
                    </Button>
                  )}
                </div>
                {asked === name && (
                  <div className={`${parts.sure} ${styles.asks}`} role="group" aria-label={`Delete ${name}?`}>
                    <span>
                      {needed !== undefined && `${needed} `}Delete it for good?
                    </span>
                    <span className={parts.acts}>
                      <Button size="small" look="stop" onPress={busy ? undefined : () => remove(name)}>
                        Delete it
                      </Button>
                      <Button size="small" look="ghost" onPress={busy ? undefined : () => setAsked(undefined)}>
                        Keep it
                      </Button>
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}
