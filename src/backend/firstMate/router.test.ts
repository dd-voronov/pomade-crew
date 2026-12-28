import { describe, expect, it } from "vitest";

import type { Knowledge } from "./knows.ts";
import { routerOf, type SortAsk } from "./router.ts";
import type { AskModel, Run, RunEnd } from "./runs.ts";
import { cut } from "./segments.ts";

const KNOWS: Knowledge = {
  owner: "Nora bakes.",
  groups: [
    { id: "id-bakery", name: "Bakery", about: "Bread and the till.", projects: [{ name: "Till", about: "The counter." }], open: [{ is: "task", key: "SHOP-9", title: "Shipping" }] },
    { id: "id-quiz", name: "QuizLab", projects: [{ name: "Questions" }], open: [] },
    { id: "id-money", name: "Money", projects: [], open: [{ is: "card", title: "Which tax form?" }] },
  ],
  ungrouped: ["Workspace", "Boat"],
};
const PICKS = [{ model: "haiku", effort: "low" }, { model: "sonnet", effort: "medium" }];
const signal = new AbortController().signal;
/** [1] the till, [2] the quiz, [3] its reason. */
const TEXT = "The till is off by a cent. Add a sound to the quiz, because nobody looks at the clock.";

/** A model that gives these answers one after the other. */
function world(...ends: (object | RunEnd)[]) {
  const runs: (Run & { model: string })[] = [];
  const ask: AskModel = (pick, run) => {
    runs.push({ ...run, model: pick.model });
    const end = ends[runs.length - 1] ?? {};
    return Promise.resolve("none" in end || "said" in end ? (end as RunEnd) : { form: end, said: "", costUsd: 0.01 });
  };
  const router = routerOf({ ask, models: () => Promise.resolve(PICKS) });
  const sort = (more: Partial<SortAsk> = {}) => router.sort({ message: TEXT, files: [], knows: KNOWS, latest: [], questions: [], mentioned: "", ...more }, signal);
  return { runs, router, sort };
}
const request = (pieces: number[], groups: string[], why = "It is theirs.") => ({ pieces, groups, why });
const GAVE_UP = { requests: [{ words: TEXT, goes: { asks: { likely: [], why: "I could not tell which group this is for." } } }], answers: [], costUsd: 0.02 };

describe("a message", () => {
  it("is cut into requests that go where one group is named, in the Owner's own words", async () => {
    const { sort, runs } = world({ requests: [request([2, 3], ["g2"]), request([1], ["g1"])] });
    expect(await sort()).toEqual({
      ok: true,
      sorted: {
        requests: [
          { words: "The till is off by a cent.", goes: { to: { id: "id-bakery", name: "Bakery" }, by: "first-mate" } },
          { words: "Add a sound to the quiz, because nobody looks at the clock.", goes: { to: { id: "id-quiz", name: "QuizLab" }, by: "first-mate" } },
        ],
        answers: [],
        costUsd: 0.01,
      },
    });
    expect(runs).toHaveLength(1);
    expect(runs[0]?.text).toContain('g1 Bakery: Bread and the till.\n  project Till: The counter.\n  open task SHOP-9 "Shipping"\ng2 QuizLab\n');
    expect(runs[0]?.text).toContain("[1] The till is off by a cent.\n[2] Add a sound to the quiz,\n[3] because nobody looks at the clock.");
    expect(runs[0]?.text).toContain("Workspace\nBoat");
  });

  it("asks the Owner when several groups are named, or none", async () => {
    const { sort } = world({ requests: [request([1], ["g1", "g3"], "Both g1 Bakery and Money (g3) have a till."), request([2, 3], [], "")] });
    expect(await sort()).toMatchObject({
      sorted: {
        requests: [
          { goes: { asks: { likely: ["id-bakery", "id-money"], why: "Both Bakery and Money have a till." } } },
          { goes: { asks: { likely: [], why: "I could not tell which group this is for." } } },
        ],
      },
    });
  });

  it("goes whole to the one group that has all of it", async () => {
    const { sort } = world({ requests: [request([1], ["g1"]), request([2, 3], ["g1"])] });
    expect(await sort()).toMatchObject({ sorted: { requests: [{ words: TEXT, goes: { to: { id: "id-bakery" } } }] } });
  });

  it("may be for the First Mate itself, in part", async () => {
    const { sort } = world({ requests: [request([1], ["g1"])], forMe: { pieces: [2, 3], reply: "QuizLab (g2) has it." } }, { requests: [request([1, 2, 3], ["g1"])], forMe: { pieces: [2], reply: "Noted." } });
    expect(await sort()).toMatchObject({ sorted: { requests: [{ words: "The till is off by a cent." }], reply: "QuizLab has it." } });
    // What a group hears anyway needs no word of the First Mate's.
    expect(await sort()).toMatchObject({ sorted: { requests: [{ words: TEXT }] } });
    expect((await world({ requests: [request([1, 2, 3], ["g1"])], forMe: { pieces: [2], reply: "Noted." } }).sort()) as object).not.toHaveProperty("sorted.reply");
    // Nor is one asked for.
    const { sort: again, runs } = world({ requests: [request([1, 2, 3], ["g1"])], forMe: { pieces: [1], question: false } });
    expect(await again()).toMatchObject({ sorted: { requests: [{ words: TEXT }] } });
    expect(runs).toHaveLength(1);
  });

  it("begins a conversation with a question, with the documents the Owner wants changed", async () => {
    const mine = (more: object) => ({ requests: [request([1], ["g1"])], forMe: { pieces: [2, 3], ...more } });
    const { sort, runs } = world(mine({ question: true, reply: "I only pass on." }), mine({ question: false, changes: ["CAPTAIN.md", "notes.md"] }), mine({ question: false }), mine({ question: false, reply: "Noted." }));
    const asked = await sort();
    expect(asked).toMatchObject({ sorted: { requests: [{ words: "The till is off by a cent." }], talk: { words: "Add a sound to the quiz, because nobody looks at the clock.", changes: [] } } });
    expect(asked).not.toHaveProperty("sorted.reply");
    const changes = await sort();
    expect(changes).toMatchObject({ sorted: { talk: { changes: ["CAPTAIN.md"] } } });
    expect(changes).not.toHaveProperty("sorted.reply");
    // Without a question it has to say something.
    expect(await sort()).toMatchObject({ sorted: { reply: "Noted." } });
    expect(runs[3]?.text).toContain("forMe has no reply.");
  });

  it("is sorted with what is known of the workspace", async () => {
    const { sort, runs } = world({ requests: [request([1, 2, 3], ["g1"])] });
    await sort({ knows: { ...KNOWS, workspace: "Bakery things.", folders: ["Projects", "Recipes"], instructions: "Be brief.", groups: [{ id: "id-bakery", name: "Bakery", projects: [], open: [{ is: "task", key: "SHOP-9", title: "Shipping", began: true }, { is: "task", key: "SHOP-10", title: "Codes", began: false }] }] } });
    for (const each of ["<workspace>\nBakery things.\n", "<folders_of_the_workspace>\nProjects\nRecipes\n", "Be brief.\n</instructions_of_the_workspace>", 'SHOP-9 "Shipping", begun\n', 'SHOP-10 "Codes", not begun\n']) expect(runs[0]?.text).toContain(each);
  });

  it("never loses the beginning of a sentence that a group gets", async () => {
    const { sort } = world({ requests: [request([2], ["g1"])], forMe: { pieces: [1], reply: "A heading." } });
    const end = await sort({ message: "Tomatoes: when do we plant them?" });
    expect(end).toEqual({ ok: true, sorted: { requests: [{ words: "Tomatoes: when do we plant them?", goes: { to: { id: "id-bakery", name: "Bakery" }, by: "first-mate" } }], answers: [], costUsd: 0.01 } });
  });

  it("asks which of the two a sentence is that the form makes a request and a talk of", async () => {
    const both = { requests: [request([1, 2], ["g1"])], forMe: { pieces: [3], question: true } };
    const end = await world(both).sort();
    expect(end).toMatchObject({ sorted: { requests: [{ words: "The till is off by a cent." }], unsure: { words: "Add a sound to the quiz, because nobody looks at the clock.", why: "Should a group do this, or do we talk about it first?" } } });
    expect(end).not.toHaveProperty("sorted.talk");
    expect(await world({ requests: [request([1], ["g1"]), { ...request([2, 3], ["g2"]), open: true }] }).sort()).toMatchObject({ sorted: { requests: [{ words: "The till is off by a cent." }], unsure: { words: "Add a sound to the quiz, because nobody looks at the clock." } } });
  });

  it.each(["Maybe we should make the button blue, it is hard to see.", "The button is hard to see, what do you think?", "Может, сделаем кнопку синей, а то её не видно?", "Что ты думаешь, не сделать ли кнопку синей?", "Может быть, нам стоит сделать кнопку синей."])("always talks about what the Owner thinks aloud, whatever the form says: %s", async (idea) => {
    const message = `Count the till. ${idea}`;
    const pieces = cut(message).map((_, at) => at + 1);
    expect(await world({ requests: [request(pieces, ["g1"])] }).sort({ message })).toEqual({ ok: true, sorted: { requests: [{ words: "Count the till.", goes: { to: { id: "id-bakery", name: "Bakery" }, by: "first-mate" } }], answers: [], talk: { words: idea, changes: [] }, costUsd: 0.01 } });
  });

  it("is sorted with the requests before it and with what it mentions", async () => {
    const { sort, runs } = world({ requests: [request([1, 2, 3], ["g1"])] });
    await sort({ latest: ['R-1 "Fix the till": Bakery'], mentioned: "> R-1, a request" });
    expect(runs[0]?.text).toContain('<requests_before>\nR-1 "Fix the till": Bakery\n</requests_before>\n\n<mentioned>\n> R-1, a request\n</mentioned>');
  });

  it("answers an open question with the pieces the Owner answered in", async () => {
    const questions = [{ id: "r-1", words: "Make it faster", likely: ["id-quiz"], why: "Two are slow." }];
    const { sort, runs } = world({ answers: [{ question: "q1", group: "g2", pieces: [1] }], requests: [request([2], ["g1"])] });
    expect(await sort({ message: "The quiz. And count the till", questions })).toMatchObject({ sorted: { answers: [{ request: "r-1", to: { id: "id-quiz" }, added: "The quiz." }], requests: [{ words: "And count the till" }] } });
    // The same pieces for the First Mate too, with nothing to say of them.
    expect(await world({ answers: [{ question: "q1", group: "g2", pieces: [1] }], requests: [], forMe: { pieces: [1], question: false } }).sort({ message: "The quiz.", questions })).toMatchObject({ sorted: { answers: [{ request: "r-1" }], requests: [], costUsd: 0.01 } });
    expect(runs[0]?.text).toContain('q1 Which group is this for: "Make it faster"? Two are slow. Likely: g2 QuizLab.');
  });
});

describe("a form that breaks a rule", () => {
  it.each([
    ["leaves out a piece", { requests: [request([1, 3], ["g1"])] }, "Nothing has the piece 2."],
    ["invents a group", { requests: [request([1, 2, 3], ["g9"])] }, "There is no group g9."],
    ["invents a piece", { requests: [request([1, 2, 3, 4], ["g1"])] }, "There is no piece 4."],
    ["has a request with no pieces", { requests: [request([1, 2, 3], ["g1"]), request([], ["g2"])] }, "A request names no pieces."],
    ["answers no open question", { requests: [request([2, 3], ["g1"])], answers: [{ question: "q1", group: "g1", pieces: [1] }] }, "There is no open question q1."],
    ["says nothing to the Owner", { requests: [], forMe: { pieces: [1, 2, 3], reply: " " } }, "forMe has no reply."],
    ["is rubbish", "no", "Nothing has the pieces 1, 2, 3."],
    ["is not there", { said: "it took too long", costUsd: 0.01 }, "it took too long"],
  ])("one that %s is asked for once more, with the reason", async (_, form, reason) => {
    const good = { requests: [request([1, 2, 3], ["g1"])] };
    const { sort, runs } = world(typeof form === "string" ? { form, said: "", costUsd: 0.01 } : form, good);
    expect(await sort()).toMatchObject({ ok: true, sorted: { requests: [{ words: TEXT, goes: { to: { id: "id-bakery" } } }], costUsd: 0.02 } });
    expect(runs[1]?.text).toContain(reason);
  });

  it("twice: the Owner is asked about the whole message", async () => {
    const { sort, runs } = world({ requests: [] }, { requests: [request([1], ["g7"])] }, { requests: [request([1, 2, 3], ["g1"])] });
    expect(await sort()).toEqual({ ok: true, sorted: GAVE_UP });
    expect(runs).toHaveLength(2);
  });
});

it("takes the next model when the account does not have one, and says why when none can run", async () => {
  const noHaiku = { none: "This account does not have the model haiku.", next: true };
  const { sort, runs } = world(noHaiku, { requests: [request([1, 2, 3], ["g1"])] });
  expect(await sort()).toMatchObject({ ok: true });
  expect(runs.map(({ model }) => model)).toEqual(["haiku", "sonnet"]);
  expect(await world(noHaiku, { none: "The allowance is used up.", next: true }).sort()).toEqual({ ok: false, why: "The allowance is used up." });
  const out = world({ none: "Claude is signed out.", next: false });
  expect(await out.sort()).toEqual({ ok: false, why: "Claude is signed out." });
  expect(out.runs).toHaveLength(1);
});

describe("files", () => {
  const files = [{ id: "f-1", name: 'till".png', kind: "picture" as const, type: "image/png", size: 5 }];
  it("are told by name and kind alone, and a message without them reads as before", async () => {
    const { sort, runs, router } = world({ requests: [request([1, 2, 3], ["g1"])] }, { requests: [request([1, 2, 3], ["g1"])] }, { groups: ["g1"], why: "Theirs." });
    await sort({ files });
    await sort();
    await router.again({ words: TEXT, files, knows: KNOWS, mentioned: "", tried: [] }, signal);
    for (const at of [0, 2]) expect(runs[at]?.text).toContain('<attached_files>\n"till\\".png" (picture)\n</attached_files>');
    expect(runs[1]?.text).not.toContain("attached");
    expect(runs[0]?.rules).toBe(runs[1]?.rules);
  });
  it("without words are the Owner's to place, and so are those with a greeting alone", async () => {
    const { sort, runs, router } = world({ requests: [], forMe: { pieces: [1], question: false, reply: "Thanks." } });
    const asks = { likely: [], why: "Which group is this for, with its files?" };
    expect(await sort({ message: " ", files })).toMatchObject({ sorted: { requests: [{ words: "", goes: { asks } }] } });
    expect(await router.again({ words: "", files, knows: KNOWS, mentioned: "", tried: [] }, signal)).toMatchObject({ ok: true, ...asks });
    expect(runs).toEqual([]);
    const { sorted } = (await sort({ message: "Here you are!", files })) as { sorted: object };
    expect(sorted).toMatchObject({ requests: [{ words: "Here you are!", goes: { asks } }] });
    expect(sorted).not.toHaveProperty("reply");
  });
});

it("makes no run where there is no group", async () => {
  const { sort, runs } = world();
  expect(await sort({ knows: { groups: [], ungrouped: [] } })).toMatchObject({ sorted: { requests: [{ words: TEXT, goes: { asks: { likely: [] } } }] } });
  expect(runs).toEqual([]);
});

describe("a request that was sent back", () => {
  const again = (router: ReturnType<typeof world>["router"], groups = ["id-bakery"]) => router.again({ words: TEXT, files: [], knows: KNOWS, mentioned: "", tried: groups.map((group) => ({ group, name: "Bakery", said: "We have no quiz." })) }, signal);
  it("goes to another group, or the Owner is asked", async () => {
    const { router, runs } = world({ groups: ["g1"], why: "Theirs." }, { groups: ["g1", "g2"], why: "Either." }, { groups: ["g3"] }, { groups: ["g3"] });
    expect(await again(router)).toMatchObject({ ok: true, to: { id: "id-quiz", name: "QuizLab" } });
    // The one that had it cannot be named.
    expect(JSON.stringify(runs[0]?.form)).toContain('["g1","g2"]');
    expect(runs[0]?.text).toContain("Bakery: We have no quiz.");
    const asked = await again(router);
    expect(asked).toMatchObject({ likely: ["id-quiz", "id-money"], why: "Either." });
    expect(asked).not.toHaveProperty("to");
    expect(await again(router)).toMatchObject({ ok: true, likely: [], costUsd: 0.02 });
  });
  it("has nowhere to go when all had it", async () => {
    const { router, runs } = world();
    expect(await again(router, ["id-bakery", "id-quiz", "id-money"])).toMatchObject({ ok: true, likely: [] });
    expect(runs).toEqual([]);
  });
});
