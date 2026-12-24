// Pomade's popups over a screen (`popups.*`), drawn as Pomade draws them: the fake host holds them and draws nothing. The
// layout and each move are the kit's, which are Pomade's own; the look follows Pomade's. What a terminal shows is made
// up, and a file is its plain text.

import type { Page } from "@playwright/test";
import type { FakeHost } from "pomade-kit/fake-host";
import { arrangePopups, closePopups, emptyPopups, layoutPopups, openBesideAt, openPopups, type PopupItem, popupRatioAt, type PopupRect, type PopupsModel } from "pomade-kit/protocol";

import { expose } from "./expose";

type Move = { does: "close" | "project"; item: PopupItem } | { does: "unroll"; at: number } | { does: "expand"; side: "main" | "beside" } | { does: "swap" } | { does: "divide"; x: number };
type Part = { item: PopupItem; kind: string; title: string; text: string };
type View = { layout: { main: PopupRect | null; beside: PopupRect | null; divider: PopupRect | null }; main: Part | null; beside: Part[]; open: number; expanded: PopupsModel["expanded"] };
declare global {
  interface Window {
    popupMove: (id: string, move: Move) => Promise<void>;
    drawPopups: (id: string, view: View | null) => void;
  }
}

/** What the fake host keeps to itself: Pomade's own side of the popups. */
type Held = { popupModels: Map<object, PopupsModel>; screenFrame: (key?: string) => object; setPopups: (frame: object, model: PopupsModel) => void };

export type PopupLayer = {
  /** Draws the popups over one screen as they are now. */
  draw(id: string, key: string | undefined): Promise<void>;
};

/** Opens popups over the screen of `key`, as a call of its frame does. */
export function openOver(fake: FakeHost, key: string, params: Parameters<typeof openPopups>[1]): void {
  const held = fake as unknown as Held;
  const frame = held.screenFrame(key);
  const next = openPopups(held.popupModels.get(frame) ?? emptyPopups(), params);
  if (!next.ok) throw new Error(next.error.message);
  held.setPopups(frame, next.model);
}

const SESSION = `● I read the ticket and the code it names.

  Read  src/roster/limits.ts
  Edit  src/roster/limits.ts      +18 −4
  Run   npm run test:unit         214 passed

● The limits come with each row now. Next I check the
  narrow window, then I put up a card.`;

/** Called once the window is loaded. `toProject` brings a project to the front. */
export async function popupLayer(page: Page, fake: FakeHost, toProject: () => Promise<void>): Promise<PopupLayer> {
  const held = fake as unknown as Held;
  const keys = new Map<string, string | undefined>();
  const pageOf = (key: string): Pick<Part, "title" | "text"> => {
    const fact = fake.browsers.facts.find((each) => each.key === key);
    if (!fact) return { title: "", text: "No page yet" };
    const { project, title } = fake.browsers.headerOf(key);
    const held = fact.state === "stopped" ? "Stopped" : fact.control === "user" ? "You have control" : fact.control === "waiting" ? "Waits for you" : "The agent has it";
    return { title: `${project} · ${title}`, text: `${fact.url}\n\n${held}` };
  };
  const partOf = (item: PopupItem): Part =>
    item.kind === "file"
      ? { item, kind: "File", title: item.path.slice(item.path.lastIndexOf("/") + 1), text: fake.readFile(item.path) }
      : item.kind === "view"
        ? { item, kind: item.label ?? "", title: item.title, text: "" }
        : item.kind === "browser"
          ? { item, kind: "Agent’s page", ...pageOf(item.key) }
          : { item, kind: "Terminal", title: fake.agentTabs.find(({ tabId }) => tabId === item.tabId)?.title ?? "", text: SESSION };
  await expose(page, "popupMove", async (id: string, move: Move) => {
    const frame = held.screenFrame(keys.get(id));
    const model = held.popupModels.get(frame);
    if (!model) return;
    const arranged = (params: Parameters<typeof arrangePopups>[1]): PopupsModel => {
      const next = arrangePopups(model, params);
      return next.ok ? next.model : model;
    };
    switch (move.does) {
      case "close":
        return held.setPopups(frame, closePopups(model, { item: move.item }));
      case "unroll":
        return held.setPopups(frame, openBesideAt(model, move.at));
      case "expand":
        return held.setPopups(frame, arranged({ expanded: model.expanded === move.side ? null : move.side }));
      case "swap":
        return held.setPopups(frame, arranged({ swapped: !model.swapped }));
      case "divide":
        return held.setPopups(frame, { ...model, ratio: popupRatioAt(model, fake.popupFrameSize.width, move.x) });
      case "project":
        return toProject();
    }
  });
  await page.addStyleTag({ content: CSS });
  await page.evaluate(() => {
    const layers = new Map<string, HTMLElement>();
    const make = (tag: string, className: string, ...children: (Node | string)[]): HTMLElement => {
      const made = document.createElement(tag);
      made.className = className;
      made.append(...children);
      return made;
    };
    const button = (className: string, name: string, words: string, press: () => void): HTMLElement => {
      const made = make("button", className, words);
      made.setAttribute("aria-label", name);
      made.addEventListener("click", press);
      return made;
    };
    /** A drag with a shield over the frame, which would take the moves. */
    const drag = (cursor: string, moved: (x: number) => void, ended: (x: number) => void): void => {
      const shield = make("div", "pop-shield");
      shield.style.cursor = cursor;
      document.body.append(shield);
      const move = ({ clientX }: PointerEvent): void => moved(clientX);
      const up = ({ clientX }: PointerEvent): void => {
        window.removeEventListener("pointermove", move);
        shield.remove();
        ended(clientX);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up, { once: true });
    };
    window.drawPopups = (id, view) => {
      const under = document.querySelector<HTMLIFrameElement>(`iframe[data-screen="${id}"]`);
      const layer = layers.get(id) ?? make("div", "pop-layer");
      layers.set(id, layer);
      if (!layer.isConnected) document.body.append(layer);
      layer.dataset.popups = id;
      layer.style.visibility = under?.style.visibility ?? "";
      const had = layer.contains(document.activeElement) && document.activeElement?.closest("section")?.getAttribute("aria-label");
      layer.replaceChildren();
      const move = (what: Move): void => void window.popupMove(id, what);
      if (view) {
        const { layout, expanded } = view;
        const two = view.beside.length > 0 && expanded === null;
        const width = [layout.main, layout.beside, layout.divider].reduce((sum, rect) => sum + (rect?.width ?? 0), 0);
        const column = (rect: PopupRect): HTMLElement => {
          const made = make("div", "pop-col");
          for (const [side, px] of Object.entries(rect)) made.style.setProperty(side, `${px}px`);
          layer.append(made);
          return made;
        };
        const popup = (part: Part, side: "main" | "beside", at: HTMLElement): HTMLElement => {
          const head = make("header", two ? "pop-head pop-grab" : "pop-head", make("span", "pop-kind", part.kind), make("span", "pop-title", part.title));
          head.append(
            button("pop-btn", "Open in project", "Open in project", () => move({ does: "project", item: part.item })),
            button("pop-icon", expanded === side ? "Back beside" : "Expand", "⤢", () => move({ does: "expand", side })),
            button("pop-icon", "Close", "×", () => move({ does: "close", item: part.item })),
          );
          head.addEventListener("pointerdown", (event) => {
            if (!two || (event.target as HTMLElement).closest("button")) return;
            const from = event.clientX;
            drag("grabbing", (x) => (at.style.transform = `translateX(${x - from}px)`), (x) => {
              at.style.transform = "";
              if (Math.abs(x - from) > width / 4) move({ does: "swap" });
            });
          });
          const body = make("div", part.kind === "Terminal" ? "pop-term" : "pop-file", part.text);
          // The inside of a view is the app's, in the frame under this layer.
          const made = make("section", part.item.kind === "view" ? "pop-box pop-view" : "pop-box", head, ...("path" in part.item ? [make("div", "pop-path", part.item.path)] : []), body);
          made.setAttribute("aria-label", `${part.kind} ${part.title}`);
          made.tabIndex = -1;
          made.addEventListener("keydown", ({ key }) => {
            // In a terminal it is the agent's.
            if (key === "Escape" && part.item.kind === "file") move({ does: "close", item: part.item });
          });
          return made;
        };
        if (view.main && layout.main) {
          const at = column(layout.main);
          at.append(popup(view.main, "main", at));
        }
        if (layout.divider) {
          const divider = column(layout.divider);
          divider.className = "pop-divider";
          divider.setAttribute("role", "separator");
          divider.addEventListener("pointerdown", () => drag("col-resize", (x) => move({ does: "divide", x }), () => undefined));
        }
        if (layout.beside) {
          const at = column(layout.beside);
          view.beside.forEach((part, index) => {
            if (index === view.open) return at.append(popup(part, "beside", at));
            const line = button("pop-unroll", `${part.kind} ${part.title}`, "", () => move({ does: "unroll", at: index }));
            line.append(make("span", "pop-kind", part.kind), make("span", "pop-title", part.title));
            at.append(make("div", "pop-roll", line, button("pop-icon", `Close ${part.title}`, "×", () => move({ does: "close", item: part.item }))));
          });
        }
      }
      if (typeof had !== "string") return;
      const again = layer.querySelector<HTMLElement>(`section[aria-label="${had}"]`);
      if (again) again.focus();
      else under?.focus();
    };
  });
  return {
    async draw(id, key) {
      keys.set(id, key);
      const model = held.popupModels.get(held.screenFrame(key));
      const { width, height } = fake.popupFrameSize;
      const view: View | null = model?.main
        ? { layout: layoutPopups(model, width, height), main: model.main.kind === "card" ? null : partOf(model.main), beside: model.beside.map(partOf), open: model.open, expanded: model.expanded }
        : null;
      await page.evaluate(([to, drawn]) => window.drawPopups(to, drawn), [id, view] as const).catch(() => undefined);
    },
  };
}

const CSS = `
.pop-layer { position: fixed; inset: 0; z-index: 2; pointer-events: none; font: 13px/1.45 -apple-system, sans-serif; color: #1f2328; }
.pop-col { position: absolute; display: flex; flex-direction: column; gap: 6px; pointer-events: auto; }
.pop-box { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; outline: none; box-sizing: border-box; background: #fff; border: 1px solid #c9ced6; border-radius: 10px; box-shadow: 0 6px 24px rgb(0 0 0 / 0.12); }
.pop-col:has(> .pop-view) { pointer-events: none; }
.pop-view { background: none; }
.pop-view > .pop-head { background: #fff; pointer-events: auto; }
.pop-head { flex: none; display: flex; align-items: center; gap: 8px; box-sizing: border-box; min-height: 40px; padding: 6px 8px 6px 18px; user-select: none; }
.pop-grab { cursor: grab; }
.pop-kind { flex: none; padding: 0 6px; border-radius: 4px; font: 11px/18px -apple-system, sans-serif; background: rgb(0 0 0 / 0.07); color: #6b7280; }
.pop-title { flex: 1; min-width: 0; font: 11px ui-monospace, monospace; color: #6b7280; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pop-path { flex: none; padding: 0 18px 6px; font: 11px ui-monospace, monospace; color: #9aa1ab; }
.pop-btn { height: 24px; padding: 0 8px; border: 1px solid #c9ced6; border-radius: 4px; background: #fff; font: 500 12px -apple-system, sans-serif; white-space: nowrap; }
.pop-icon { flex: none; width: 24px; height: 24px; padding: 0; border: 0; background: none; color: #6b7280; font-size: 14px; line-height: 1; }
.pop-term { flex: 1; min-height: 0; overflow: auto; padding: 12px 18px; background: #1e2127; color: #d7dae0; font: 12px/1.6 ui-monospace, monospace; white-space: pre-wrap; }
.pop-file { flex: 1; min-height: 0; overflow: auto; padding: 4px 18px 18px; border-top: 1px solid #e5e7eb; white-space: pre-wrap; }
.pop-roll { flex: none; pointer-events: auto; display: flex; align-items: center; box-sizing: border-box; height: 34px; padding-right: 8px; border: 1px solid #c9ced6; border-radius: 8px; background: #fff; }
.pop-unroll { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; height: 100%; padding: 0 0 0 18px; border: 0; background: none; text-align: left; }
.pop-divider { position: absolute; display: grid; place-items: center; cursor: col-resize; pointer-events: auto; }
.pop-divider::after { content: ""; width: 3px; height: 40px; border-radius: 2px; background: #c9ced6; }
.pop-shield { position: fixed; inset: 0; z-index: 3; }
`;
