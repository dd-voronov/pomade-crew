// The message field. Enter sends, Shift+Enter makes a new line, `@` finds requests and conversations. Files and pictures
// come by paste, by drop and by the button.

import type { HostClient } from "pomade-kit/sdk";
import { type ClipboardEvent, type KeyboardEvent, type ReactElement, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

import { Button } from "../core/Button";
import { shortTime } from "../core/time";
import { useNow } from "../core/useNow";
import type { Chosen } from "../session/chosenFiles";
import { Clip } from "../session/marks";
import { FileChip } from "../session/SessionLine";
import { find } from "./calls";
import styles from "./Field.module.css";
import parts from "./parts.module.css";
import { askedAt, type Found, stateOf, together } from "./standing";

const MOST = 6;
/** A letter is waited for this long, so that not each one asks. */
const ASKS_AFTER_MS = 120;

function useFound(host: HostClient, words: string | undefined): Found[] | undefined {
  const [found, setFound] = useState<Found[]>();
  const now = useNow();
  useEffect(() => {
    if (words === undefined) return;
    let current = true;
    const timer = setTimeout(
      () => {
        find(host, words).then(
          ({ requests, conversations }) => {
            if (current) setFound(together(requests, conversations, { request: (line) => stateOf(line).words, conversation: ({ at }) => `conversation, ${shortTime(at, now)}` }).slice(0, MOST));
          },
          (error: unknown) => console.error("Crew: requests and conversations were not looked up", error),
        );
      },
      words === "" ? 0 : ASKS_AFTER_MS,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [host, words, now]);
  return words === undefined ? undefined : found;
}

export type FieldProps = {
  host: HostClient;
  field: RefObject<HTMLTextAreaElement | null>;
  text: string;
  files: readonly Chosen[];
  placeholder: string;
  off: boolean;
  /** Files are held over the screen. */
  over: boolean;
  onText: (text: string) => void;
  onFiles: (files: File[]) => void;
  onTakeAway: (id: string) => void;
  onSend: () => void;
  /** Arrow up in the empty field. */
  onUp: () => void;
};

export function Field({ host, field, text, files, placeholder, off, over, onText, onFiles, onTakeAway, onSend, onUp }: FieldProps): ReactElement {
  const [asked, setAsked] = useState<{ from: number; words: string }>();
  const [at, setAt] = useState(0);
  const caret = useRef<number>(undefined);
  const picker = useRef<HTMLInputElement>(null);
  const found = useFound(host, asked?.words);
  const lit = Math.min(at, Math.max(0, (found?.length ?? 0) - 1));
  useLayoutEffect(() => {
    if (caret.current === undefined) return;
    field.current?.setSelectionRange(caret.current, caret.current);
    caret.current = undefined;
  });
  const take = (number: string) => {
    if (!asked) return;
    const before = `${text.slice(0, asked.from)}${number} `;
    caret.current = before.length;
    onText(before + text.slice(asked.from + 1 + asked.words.length).replace(/^ /, ""));
    setAsked(undefined);
    field.current?.focus({ preventScroll: true });
  };
  const press = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (asked) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setAsked(undefined);
        return;
      }
      const chosen = found?.[lit];
      if (found && chosen) {
        const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
        if (step !== 0) {
          event.preventDefault();
          setAt((lit + step + found.length) % found.length);
          return;
        }
        if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
          event.preventDefault();
          take(chosen.number);
          return;
        }
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!event.repeat) onSend();
    } else if (event.key === "ArrowUp" && text === "") {
      event.preventDefault();
      onUp();
    }
  };
  const focus = () => field.current?.focus({ preventScroll: true });
  return (
    <>
      {files.length > 0 && (
        <div className={styles.chosen}>
          {files.map(({ id, name, file, src }) => (
            <FileChip key={id} name={name} bytes={file.size} sign={src === undefined ? undefined : <img src={src} alt="" />}>
              <button
                type="button"
                aria-label={`Take away ${name}`}
                title="Take away"
                data-in-a-row=""
                onClick={() => {
                  onTakeAway(id);
                  focus();
                }}
              >
                ×
              </button>
            </FileChip>
          ))}
        </div>
      )}
      <form
        className={styles.field}
        data-field=""
        data-off={off || undefined}
        data-over={over || undefined}
        onSubmit={(event) => {
          event.preventDefault();
          onSend();
        }}
      >
        {asked && found && (
          <ul className={styles.mentions} id="mentions" role="listbox" aria-label="Requests and conversations">
            {found.map(({ number, words, tail }, index) => (
              <li
                key={number}
                id={`mention-${number}`}
                role="option"
                aria-selected={index === lit}
                onPointerDown={(event) => {
                  event.preventDefault();
                  take(number);
                }}
                onPointerEnter={() => setAt(index)}
              >
                <code className={parts.num}>{number}</code>
                <span>{words}</span>
                <small>{tail}</small>
              </li>
            ))}
            {found.length === 0 && <li className={styles.nothing}>No request or conversation has this in it.</li>}
          </ul>
        )}
        <textarea
          ref={field}
          rows={1}
          disabled={off}
          placeholder={placeholder}
          aria-label="Message the First Mate"
          role="combobox"
          aria-expanded={asked !== undefined && found !== undefined}
          aria-controls="mentions"
          aria-autocomplete="list"
          aria-activedescendant={asked && found?.[lit] ? `mention-${found[lit].number}` : undefined}
          value={text}
          onChange={({ target }) => {
            onText(target.value);
            setAsked(askedAt(target.value, target.selectionStart));
            setAt(0);
          }}
          onKeyDown={press}
          onBlur={() => setAsked(undefined)}
          onPaste={(event: ClipboardEvent) => {
            if (event.clipboardData.files.length === 0) return;
            event.preventDefault();
            onFiles([...event.clipboardData.files]);
          }}
        />
        <button type="button" className={styles.add} title="Add files" aria-label="Add files for the First Mate" disabled={off} onClick={() => picker.current?.click()}>
          <Clip />
        </button>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          onChange={({ target }) => {
            onFiles([...(target.files ?? [])]);
            target.value = "";
          }}
        />
        <Button look="primary" onPress={off || (text.trim() === "" && files.length === 0) ? undefined : onSend}>
          Send
        </Button>
      </form>
    </>
  );
}
