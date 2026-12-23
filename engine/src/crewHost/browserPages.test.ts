import type { BrowserPagesNews } from "@core/browser/hostPages";
import { expect, it, vi } from "vitest";
import type { EngineBrowserNews, EngineBrowsers } from "../../../src/engine/browsers";
import { crewPages } from "./browserPages";
import { crewHost } from "./host";

it("tells the core of its pages once it is up, and inside it", () => {
  let told: EngineBrowserNews | undefined;
  const browsers = {
    attach: vi.fn((news: EngineBrowserNews) => void (told = news)),
  } as unknown as EngineBrowsers;
  let inside = false;
  const { pages, up, down } = crewPages(browsers, (work) => {
    inside = true;
    try {
      return work();
    } finally {
      inside = false;
    }
  });
  const heard: [string, boolean][] = [];
  const hear = (what: string) => () => void heard.push([what, inside]);
  pages.attach({
    changed: hear("changed"),
    returned: hear("returned"),
    slotFree: hear("slotFree"),
    unanswered: hear("unanswered"),
    isOpen: () => inside,
  } satisfies BrowserPagesNews);
  expect(browsers.attach).not.toHaveBeenCalled();
  up();
  told?.changed("t1", undefined, undefined);
  told?.returned("t1", { site: "quiz.example", once: "pomade:1" });
  told?.slotFree("t1", { once: "pomade:2" });
  told?.unanswered("t1", { site: "quiz.example", url: "https://quiz.example/", once: "pomade:3" });
  expect(heard).toEqual([
    ["changed", true],
    ["returned", true],
    ["slotFree", true],
    ["unanswered", true],
  ]);
  expect(told?.isOpen("t1")).toBe(true);
  down();
  expect(() => told?.returned("t1", { site: "quiz.example", once: "pomade:4" })).toThrow();
  expect(heard).toHaveLength(4);
});

it("hands the core Crew's pages, and none when Crew has none", () => {
  const given = { dataDir: "/data", version: "1.0.0", built: "/built", say: () => {} };
  const { pages } = crewPages({} as EngineBrowsers, (work) => work());
  expect(crewHost({ ...given, browserPages: pages }).browserPages).toBe(pages);
  expect(crewHost(given)).not.toHaveProperty("browserPages");
});
