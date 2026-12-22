import { type ReactElement, useEffect, useLayoutEffect, useRef, useState } from "react";

import styles from "./Menu.module.css";

/** `note` is a quieter line under the label; `apart`: chosen with Cmd. */
export type MenuItem = { label: string; note?: string; run: (apart: boolean) => void };

/** The room a menu keeps to the window's edges. */
const EDGE = 8;

/** A menu at a point of the window, for a right-click or a name with several meanings. It has the keyboard, and closes when it loses it. */
export function Menu({ at, label, items, onClose }: { at: { x: number; y: number }; label: string; items: readonly MenuItem[]; onClose: () => void }): ReactElement {
  const menu = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(at);
  useLayoutEffect(() => {
    if (!menu.current) return;
    const { offsetWidth, offsetHeight } = menu.current;
    setPlace({ x: Math.max(EDGE, Math.min(at.x, window.innerWidth - offsetWidth - EDGE)), y: Math.max(EDGE, Math.min(at.y, window.innerHeight - offsetHeight - EDGE)) });
  }, [at]);
  useEffect(() => {
    const before = document.activeElement;
    menu.current?.focus();
    return () => {
      if (before instanceof HTMLElement && document.activeElement === document.body) before.focus({ preventScroll: true });
    };
  }, []);

  const step = (by: number) => {
    const all = [...(menu.current?.querySelectorAll("button") ?? [])];
    const now = all.findIndex((item) => item === document.activeElement);
    all[now < 0 ? (by > 0 ? 0 : all.length - 1) : (now + by + all.length) % all.length]?.focus();
  };
  return (
    <div
      ref={menu}
      className={styles.menu}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      style={{ left: place.x, top: place.y }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown") step(1);
        else if (event.key === "ArrowUp") step(-1);
        else if (event.key === "Escape" || event.key === "Tab") onClose();
        else return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {items.map((item, index) => (
        <button
          key={index}
          type="button"
          role="menuitem"
          tabIndex={-1}
          className={styles.item}
          onClick={(event) => {
            onClose();
            item.run(event.metaKey || event.ctrlKey);
          }}
        >
          {item.label}
          {item.note !== undefined && <small>{item.note}</small>}
        </button>
      ))}
    </div>
  );
}
