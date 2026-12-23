import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { crewmatesSetting, crewPlaces } from "./crewPlaces.ts";

const working = (...lanes: string[]) => ({ turns: lanes.map((lane) => ({ lane })), background: false });

describe("the limit of crewmates over all groups", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("counts the crewmates of every group and those about to start, and no first mate", () => {
    const places = crewPlaces(() => 2);
    const [apps, shops] = [places.of("apps"), places.of("shops")];
    places.heard("apps", working("firstmate", "a-1"));
    expect(shops.take("s-1", false)).toBeUndefined();
    expect(apps.take("a-2", false)).toBe("It waits for a place: at most 2 crewmates work at a time, over all groups.");
    expect(shops.take("s-1", false)).toBeUndefined();
    places.heard("shops", working("s-1"));
    expect(apps.take("a-2", false)).toBeDefined();
    places.heard("shops", working());
    expect(apps.take("a-2", false)).toBeUndefined();
  });

  it("never holds what the Owner starts, and counts it", () => {
    const places = crewPlaces(() => 1);
    expect(places.of("apps").take("a-1", false)).toBeUndefined();
    expect(places.of("apps").take("a-2", true)).toBeUndefined();
    places.heard("apps", working("a-2"));
    expect(places.of("apps").take("a-3", false)).toContain("at most 1 crewmate works");
  });

  it("tells the groups that were refused when a place is free, once each", () => {
    const places = crewPlaces(() => 1);
    const heard: string[] = [];
    for (const group of ["apps", "shops", "home"]) places.of(group).onFree(() => void heard.push(group));
    places.heard("home", working("h-1"));
    places.of("shops").take("s-1", false);
    places.of("apps").take("a-1", false);
    places.heard("apps", working("firstmate"));
    expect(heard).toEqual([]);
    places.heard("home", working());
    places.heard("home", working());
    expect(heard).toEqual(["shops", "apps"]);
  });

  it("has one group look again, whatever it waits for", () => {
    const places = crewPlaces(() => 1);
    const heard: string[] = [];
    for (const group of ["apps", "shops"]) places.of(group).onFree(() => void heard.push(group));
    places.look("shops");
    places.look("gone");
    expect(heard).toEqual(["shops"]);
  });

  it("takes back a place whose crewmate never began, and those of an engine that ended", () => {
    const places = crewPlaces(() => 1);
    places.of("apps").take("a-1", false);
    expect(places.of("shops").take("s-1", false)).toBeDefined();
    vi.advanceTimersByTime(60_000);
    expect(places.of("shops").take("s-1", false)).toBeUndefined();
    places.heard("shops", undefined);
    expect(places.of("apps").take("a-1", false)).toBeUndefined();
  });
});

describe("the setting `crewmates`", () => {
  let workspace = "";
  beforeEach(() => {
    workspace = mkdtempSync(join(tmpdir(), "crew-places-test-"));
    mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
  });
  afterEach(() => rmSync(workspace, { recursive: true, force: true }));
  const set = (text: string): void => writeFileSync(join(workspace, "Apps/pomade-crew/settings.json"), text);

  it("is four without one, is read at each use, and is four for what makes no sense, said once", () => {
    const said: string[] = [];
    const limit = crewmatesSetting(workspace, (words) => void said.push(words));
    expect(limit()).toBe(4);
    set('{"sessions":"own","crewmates":2}');
    expect(limit()).toBe(2);
    expect(said).toEqual([]);
    for (const text of ['{"crewmates":0}', '{"crewmates":1.5}', '{"crewmates":"6"}', "{"]) {
      set(text);
      expect([limit(), limit()], text).toEqual([4, 4]);
    }
    expect(said).toHaveLength(4);
  });
});
