import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { crewPlaces } from "./crewPlaces.ts";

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

  it("has those that wait look again once the limit is higher, and not for a lower one", () => {
    let limit = 1;
    const places = crewPlaces(() => limit);
    const heard: string[] = [];
    places.of("shops").onFree(() => void heard.push("shops"));
    places.heard("apps", working("a-1", "a-2"));
    places.of("shops").take("s-1", false);
    limit = 2;
    places.limitChanged();
    expect(heard).toEqual([]);
    limit = 3;
    places.limitChanged();
    expect(heard).toEqual(["shops"]);
    expect(places.of("shops").take("s-1", false)).toBeUndefined();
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
