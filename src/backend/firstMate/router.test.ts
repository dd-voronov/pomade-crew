import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { tempFolder } from "../tasks.fixture.ts";
import type { Knowledge } from "./knows.ts";
import { type AskModel, modelRuns, type RunEnd, routerOf, type Run, type SortAsk } from "./router.ts";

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
  const sort = (more: Partial<SortAsk> = {}) => router.sort({ message: TEXT, knows: KNOWS, earlier: [], questions: [], ...more }, signal);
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
    expect(await sort()).toMatchObject({ sorted: { requests: [{ words: "The till is off by a cent." }], toMe: ["Add a sound to the quiz, because nobody looks at the clock."], reply: "QuizLab has it." } });
    // What a group hears anyway needs no word of the First Mate's.
    expect(await sort()).toMatchObject({ sorted: { requests: [{ words: TEXT }] } });
    expect((await world({ requests: [request([1, 2, 3], ["g1"])], forMe: { pieces: [2], reply: "Noted." } }).sort()) as object).not.toHaveProperty("sorted.reply");
  });

  it("never loses the beginning of a sentence that a group gets", async () => {
    const { sort } = world({ requests: [request([2], ["g1"])], forMe: { pieces: [1], reply: "A heading." } });
    const end = await sort({ message: "Tomatoes: when do we plant them?" });
    expect(end).toEqual({ ok: true, sorted: { requests: [{ words: "Tomatoes: when do we plant them?", goes: { to: { id: "id-bakery", name: "Bakery" }, by: "first-mate" } }], answers: [], costUsd: 0.01 } });
  });

  it("answers an open question with the pieces the Owner answered in", async () => {
    const questions = [{ id: "r-1", words: "Make it faster", likely: ["id-quiz"], why: "Two are slow." }];
    const { sort, runs } = world({ answers: [{ question: "q1", group: "g2", pieces: [1] }], requests: [request([2], ["g1"])] });
    expect(await sort({ message: "The quiz. And count the till", questions })).toMatchObject({ sorted: { answers: [{ request: "r-1", to: { id: "id-quiz" }, added: "The quiz." }], requests: [{ words: "And count the till" }] } });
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

it("makes no run where there is no group", async () => {
  const { sort, runs } = world();
  expect(await sort({ knows: { groups: [], ungrouped: [] } })).toMatchObject({ sorted: { requests: [{ words: TEXT, goes: { asks: { likely: [] } } }] } });
  expect(runs).toEqual([]);
});

describe("a request that was sent back", () => {
  const again = (router: ReturnType<typeof world>["router"], groups = ["id-bakery"]) => router.again({ words: TEXT, knows: KNOWS, tried: groups.map((group) => ({ group, name: "Bakery", said: "We have no quiz." })) }, signal);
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

describe("a run of Claude Code", () => {
  /** A stand-in for `claude` that does `what`. */
  function claude(what: string, runMs?: number) {
    const root = tempFolder();
    const bin = join(root, "bin");
    mkdirSync(bin);
    const noted = join(root, "noted.json");
    writeFileSync(join(bin, "main.mjs"), `import { readFileSync, writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(noted)}, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), input: readFileSync(0, "utf8"), config: process.env.CLAUDE_CONFIG_DIR }));\n${what}\n`);
    writeFileSync(join(bin, "claude"), `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec "${process.execPath}" "${join(bin, "main.mjs")}" "$@"\n`);
    chmodSync(join(bin, "claude"), 0o755);
    const ask = modelRuns({ folder: join(root, "empty"), configDir: join(root, "crew"), home: root, env: { PATH: `${bin}:/usr/bin:/bin` }, ...(runMs === undefined ? {} : { runMs }) });
    return { root, run: () => ask({ model: "haiku", effort: "low" }, { rules: "RULES", text: "-p is my message", form: { type: "object" }, signal }), noted: () => JSON.parse(readFileSync(noted, "utf8")) as { args: string[]; cwd: string; input: string; config: string } };
  }
  const says = (result: object): string => `console.log(JSON.stringify(${JSON.stringify({ type: "result", ...result })}));`;

  it("has no tools, no settings and no session, and gives the form", async () => {
    const { run, noted, root } = claude(says({ result: "{}", structured_output: { requests: [] }, total_cost_usd: 0.002 }));
    expect(await run()).toEqual({ form: { requests: [] }, said: "{}", costUsd: 0.002 });
    const { args, cwd, input, config } = noted();
    expect(args).toEqual(["-p", "--system-prompt", "RULES", "--json-schema", '{"type":"object"}', "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence", "--output-format", "json", "--model", "haiku", "--effort", "low"]);
    expect({ cwd, input, config }).toEqual({ cwd: join(root, "empty"), input: "-p is my message", config: join(root, "crew") });
  });

  it.each([
    ["Not logged in · Please run /login", { none: "Claude is signed out.", next: false }],
    ["You've hit your session limit · resets 9pm", { none: "The allowance is used up.", next: true }],
    ["There's an issue with the selected model (haiku).", { none: "This account does not have the model haiku.", next: true }],
    ["API Error: 529 overloaded", { none: "Claude does not answer now: API Error: 529 overloaded", next: false }],
    ["I'd rather not.", { said: "I'd rather not.", costUsd: 0 }],
  ])("that ends with %s", async (result, end) => {
    expect(await claude(says({ result })).run()).toEqual(end);
  });

  it("is ended when it takes too long", async () => {
    expect(await claude("setInterval(() => {}, 1000);", 700).run()).toEqual({ said: "it took too long", costUsd: 0 });
  });
});
