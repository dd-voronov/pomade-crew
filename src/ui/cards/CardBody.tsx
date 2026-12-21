// A card's body in its own frame: the agent's HTML drawn as it wrote it, contained by `body/containment.ts`.
// The frame is as tall as its content, so the card scrolls and the frame never does.

import { type ReactElement, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { BodyCommand, BodyMessage } from "./body/bridge";
import { FRAME_SANDBOX } from "./body/containment";
import { bodyDocument, type BodyParts } from "./body/document";
import styles from "./CardBody.module.css";

/** Until the body says its height: two lines. */
const FIRST_HEIGHT = 48;

export type CardBodyProps = Omit<BodyParts, "inset" | "theme"> & {
  title: string;
  /** The room at the top right the body's first lines keep clear; its height may change as the card is laid out. */
  inset?: { width: number; height: number } | undefined;
  /** A press on a link or a picture; without the callback the press does nothing. */
  onOpenLink?: ((href: string) => void) | undefined;
  onOpenPicture?: ((index: number) => void) | undefined;
};

export function CardBody({ title, body, strip, inset, locked, picks, pictures, onOpenLink, onOpenPicture }: CardBodyProps): ReactElement {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(FIRST_HEIGHT);
  const { lead, trail } = strip;
  const insetWidth = inset?.width;
  const insetHeight = inset?.height ?? 0;

  // The document is made once a body: a change of the inset's height is told to the frame, never reloads it.
  const document = useMemo(
    () =>
      bodyDocument({
        body,
        strip: { lead, trail },
        locked,
        inset: insetWidth === undefined ? undefined : { width: insetWidth, height: 0 },
        picks,
        pictures,
        theme: window.document.documentElement.dataset.theme ?? "light",
      }),
    [body, lead, trail, locked, insetWidth, picks, pictures],
  );

  const tell = useRef<() => void>(() => undefined);
  useLayoutEffect(() => {
    tell.current = () => {
      if (insetWidth === undefined) return;
      const command: BodyCommand = { insetHeight };
      // The frame has an origin of its own that no address names.
      frame.current?.contentWindow?.postMessage({ crewBody: command }, "*");
    };
    tell.current();
  }, [insetWidth, insetHeight]);

  useEffect(() => {
    const hear = (event: MessageEvent<{ crewCard?: BodyMessage } | null>) => {
      if (event.source === null || event.source !== frame.current?.contentWindow) return;
      const said = event.data?.crewCard;
      switch (said?.type) {
        case "size":
          if (Number.isFinite(said.height)) setHeight(Math.max(0, said.height));
          break;
        case "link":
          onOpenLink?.(said.href);
          break;
        case "picture":
          onOpenPicture?.(said.index);
          break;
        case "key": {
          const { key, code, metaKey, ctrlKey, altKey, shiftKey } = said;
          // The kit forwards the page's own shortcuts to Pomade; one pressed in the body becomes the page's.
          window.dispatchEvent(new KeyboardEvent("keydown", { key, code, metaKey, ctrlKey, altKey, shiftKey, cancelable: true }));
          break;
        }
        case undefined:
      }
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, [onOpenLink, onOpenPicture]);

  return (
    <iframe
      ref={frame}
      className={styles.frame}
      title={`${title} body`}
      sandbox={FRAME_SANDBOX}
      scrolling="no"
      srcDoc={document}
      style={{ height }}
      onLoad={() => tell.current()}
    />
  );
}
