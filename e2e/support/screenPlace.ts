// Pomade's full-screen place over the kit's window. The window draws the strip, the panel and the tabs, and no screens; a
// screen the fake host was asked for (`screen.open`) is drawn here as Pomade does it: over the whole area, one frame a
// key, kept for the run and only made invisible while a project is in front, so that it keeps its size. The popups over
// it are `popupLayer.ts`.

import type { FrameLocator, Page } from "@playwright/test";
import type { FakeHost } from "pomade-kit/fake-host";
import { WORKSPACE_PROJECT_ID } from "pomade-kit/protocol";
import { connect } from "pomade-kit/sdk";

import { expose } from "./expose";
import { popupLayer } from "./popupLayer";
import { APP_PORT } from "./ports";

type Post = (message: unknown) => void;
declare global {
  interface Window {
    screenPosts: Record<string, Post>;
    screenCalls: (what: "attach" | "receive", id: string, data: unknown) => Promise<void>;
  }
}

export type ScreenPlace = {
  /** One of Crew's frames in view asks for a group's screen, or another one of Crew's, and Pomade brings it to the front, at the route if one is given. */
  open(which: string | { screen: string }, route?: string): Promise<FrameLocator>;
  /** A project comes to the front. */
  leave(): Promise<void>;
};

const idOf = (screen: string, key = ""): string => `${screen}/${key}`;
const frameOf = (id: string): string => `iframe[data-screen="${id}"]`;

const places = new WeakMap<FakeHost, Promise<ScreenPlace>>();
/** One a Pomade; asked for once the window is loaded. */
export const screenPlace = (page: Page, fake: FakeHost): Promise<ScreenPlace> => {
  const place = places.get(fake) ?? placeOf(page, fake);
  places.set(fake, place);
  return place;
};

const saysPopupsChanged = (message: unknown): boolean => (message as { name?: string }).name === "popups.changed";

async function placeOf(page: Page, fake: FakeHost): Promise<ScreenPlace> {
  const frames = new Map<string, ReturnType<FakeHost["attach"]>>();
  let inFront: string | undefined;
  /** The project behind the screen comes to the front. */
  const toProject = (): void => {
    const { id } = fake.activeProject;
    fake.setActiveProject(id === WORKSPACE_PROJECT_ID ? null : id);
  };
  const leave = async (): Promise<void> => {
    toProject();
    for (const frame of frames.values()) frame.setHidden(true);
    await show(undefined);
  };
  fake.popupFrameSize = page.viewportSize() ?? fake.popupFrameSize;
  const popups = await popupLayer(page, fake, leave);
  await expose(page, "screenCalls", (what: "attach" | "receive", id: string, data: unknown) => {
    if (what === "receive") return frames.get(id)?.receive(data);
    const post = (message: unknown): void => {
      if (saysPopupsChanged(message)) void popups.draw(id, (data as { key?: string }).key);
      void page.evaluate(([to, said]) => window.screenPosts[to as string]?.(said), [id, message]).catch(() => undefined);
    };
    frames.set(id, fake.attach(post, data as Parameters<FakeHost["attach"]>[1]));
  });
  await page.evaluate(() => void (window.screenPosts = {}));
  const show = (shown: string | undefined): Promise<void> => {
    inFront = shown;
    return page.evaluate((id) => {
      for (const each of document.querySelectorAll<HTMLIFrameElement>("iframe[data-screen]")) {
        each.style.visibility = each.dataset.screen === id ? "visible" : "hidden";
        if (each.dataset.screen === id) each.focus();
        else each.blur();
      }
      for (const each of document.querySelectorAll<HTMLElement>("[data-popups]")) each.style.visibility = each.dataset.popups === id ? "visible" : "hidden";
    }, shown);
  };
  const mount = (id: string, options: { screen: string; key?: string; route?: string }): Promise<void> =>
    page.evaluate(
      async ([at, open, src]) => {
        const kit = "/kit/fake-host/mount.js";
        const { mountApp } = (await import(kit)) as typeof import("pomade-kit/fake-host");
        const host = {
          attach(post: Post) {
            window.screenPosts[at] = post;
            void window.screenCalls("attach", at, { surface: "screen", ...open });
            return { receive: (data: unknown) => void window.screenCalls("receive", at, data), navigate() {}, setHidden() {}, detach() {} };
          },
        } as unknown as Parameters<typeof mountApp>[0];
        const { iframe } = mountApp(host, { src, surface: "screen", ...open });
        iframe.dataset.screen = at;
        Object.assign(iframe.style, { position: "fixed", inset: "0", width: "100%", height: "100%", border: "0", zIndex: "1" });
      },
      [id, options, `http://localhost:${APP_PORT}/`] as const,
    );
  return {
    async open(which, route) {
      // Pomade's own row opens a screen from anywhere; a frame that asks for one is itself in front.
      if (inFront !== undefined) toProject();
      const asking = await connect({ transport: fake.createTransport({ surface: "tab" }) });
      if (asking.status !== "connected") throw new Error(asking.status);
      await asking.host.screen.open({ ...(typeof which === "string" ? { key: which } : which), ...(route === undefined ? {} : { route }) });
      asking.host.close();
      const { screen, key } = fake.screenOpens.at(-1) ?? {};
      if (screen === undefined) throw new Error("no screen was opened");
      const id = idOf(screen, key);
      if (!frames.has(id)) await mount(id, { screen, ...(key === undefined ? {} : { key }), ...(route === undefined ? {} : { route }) });
      await show(id);
      return page.locator(frameOf(id)).contentFrame();
    },
    leave,
  };
}
