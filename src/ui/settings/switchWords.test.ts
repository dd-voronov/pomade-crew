import { expect, it } from "vitest";

import { heldWords, mateWords, staysWords, waitsWords, workWords } from "./switchWords";

const mate = (name: string, onTurn = false) => ({ groupId: name, name, onTurn });
const holder = { groupId: "g", group: "Shop", key: "SHOP-9", title: "Shipping", why: "working" } as const;
const work = (tasks: number, cards: number) => ({ groupId: "g", name: "Shop", tasks, cards });

it("counts what waits and what stays, and says nothing of nothing", () => {
  expect([{ tasks: 5, cards: 2 }, { tasks: 1, cards: 0 }, { tasks: 0, cards: 2 }, { tasks: 0, cards: 0 }].map(waitsWords)).toEqual(["5 tasks and 2 cards wait there", "1 task waits there", "2 cards wait there", undefined]);
  expect(staysWords([work(3, 1), work(2, 1)], "terminals")).toBe("5\u00a0tasks and 2\u00a0cards stay in Pomade’s terminals until you switch back:");
  expect(staysWords([work(0, 1)], "own")).toBe("1\u00a0card stays in Crew’s own sessions until you switch back:");
  expect(staysWords([], "own")).toBeUndefined();
  expect(workWords(work(2, 1))).toBe("2 tasks, 1 card");
});

it("says how many hold the switch", () => {
  expect([1, 2, 3].map((many) => heldWords(Array.from({ length: many }, () => holder)))).toEqual([
    { title: "Not now: a crewmate is at work", text: "You can switch once it is done. A crewmate you pause doesn’t hold the switch." },
    { title: "Not now: 2 crewmates are at work", text: "You can switch once both are done. A crewmate you pause doesn’t hold the switch." },
    { title: "Not now: 3 crewmates are at work", text: "You can switch once all are done. A crewmate you pause doesn’t hold the switch." },
  ]);
});

it("says which Group Leaders end, and whose turn is cut", () => {
  expect(mateWords([mate("Side projects", true)])).toMatch(/ Side projects’ Group Leader is on a turn, which is cut off\.$/);
  expect(mateWords([mate("Shop"), mate("School"), mate("Home", true)])).toBe("The Group Leaders of Shop, School and Home end. New ones begin with your next message, in a clean conversation. The old conversations stay under Past conversations. Home’s Group Leader is on a turn, which is cut off.");
  expect(mateWords([mate("Shop", true), mate("Home", true)])).toContain("The Group Leaders of Shop and Home are on a turn, which is cut off.");
  expect(mateWords([mate("Shop")])).toBe("The Group Leader of Shop ends. A new one begins with your next message, in a clean conversation. The old conversation stays under Past conversations.");
  expect(mateWords([])).toBe("New Group Leaders begin with your next message, in a clean conversation.");
});
