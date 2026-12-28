import { describe, expect, it } from "vitest";
import { type Held, heldAnswers, pictureTokens, weightOf } from "./heldAnswers";
import { FILES } from "./heldAnswers.fixtures";

type Name = keyof typeof FILES;
type Entry = Record<string, unknown>;

/** A made-up record of a session, whose requests count what is in its context as a provider does. */
class Session {
  readonly lines: Entry[] = [];
  /** What the next request takes in, by the true count. */
  private context = 20_000;
  private said = 0;
  model = "claude-opus-5-5";

  private add(line: Entry): this {
    this.lines.push({ uuid: `u-${this.lines.length}`, ...line });
    return this;
  }
  get lastUuid(): unknown {
    return this.lines.at(-1)?.uuid;
  }

  /** A request, and its answer of 300 tokens, written as one line for each call. */
  asks(...ids: string[]): this {
    const id = `m-${++this.said}`;
    const usage = { input_tokens: 5, cache_read_input_tokens: this.context - 1005, cache_creation_input_tokens: 1000 };
    this.context += 300;
    const calls = ids.map((each) => ({ type: "tool_use", id: each, name: "Read", input: {} }));
    for (const [at, block] of [{ type: "text", text: "I look." }, ...calls].entries())
      this.add({ type: "assistant", message: { id, model: this.model, role: "assistant", content: [block], usage: { ...usage, output_tokens: at === ids.length ? 300 : 3 } } });
    return this;
  }
  result(id: string, content: unknown, tokens: number): this {
    this.context += tokens;
    return this.add({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content }] } });
  }
  /** The model of today counts more tokens than the tokenizer of the fixtures. */
  file(id: string, name: Name): this {
    return this.result(id, FILES[name].text, FILES[name].tokens * 1.3);
  }
  line(entry: Entry, tokens = 0): this {
    this.context += tokens;
    return this.add(entry);
  }
  fold(compactMetadata: Entry = {}): this {
    this.context = 24_000;
    this.add({ type: "system", subtype: "compact_boundary", compactMetadata: { preTokens: 90_000, postTokens: 24_000, ...compactMetadata } });
    return this.add({ type: "user", isCompactSummary: true, message: { role: "user", content: "It read some files." } });
  }
  held(id: string): Held | undefined {
    return heldAnswers(this.lines).answers.get(id);
  }
}
const truth = (name: Name): number => FILES[name].tokens * 1.3;
const offBy = (held: Held | undefined, tokens: number): number => Math.abs((held?.tokens ?? Number.NaN) / tokens - 1);
const PNG = (width: number, height: number): string => {
  const data = Buffer.alloc(24);
  data.writeUInt32BE(0x89504e47, 0);
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  return data.toString("base64");
};
const picture = (data: string) => [{ type: "image", source: { type: "base64", media_type: "image/png", data } }];

describe("how much of the context an answer takes", () => {
  it("is what came in between two requests, when it came alone", () => {
    const session = new Session().asks("a").file("a", "code").asks("b").file("b", "prose").asks();
    expect(session.held("a")?.tokens).toBeCloseTo(truth("code"));
    expect(session.held("b")?.tokens).toBeCloseTo(truth("prose"));
  });

  it("shares what came in one turn, code beside prose and data, none off by a quarter", () => {
    const names = Object.keys(FILES) as Name[];
    const session = new Session().asks(...names);
    for (const name of names) session.file(name, name);
    session.asks();
    for (const name of names) expect(offBy(session.held(name), truth(name)), name).toBeLessThan(0.25);
    const sum = names.reduce((all, name) => all + (session.held(name)?.tokens ?? 0), 0);
    expect(sum).toBeCloseTo(names.reduce((all, name) => all + truth(name), 0));
  });

  it("leaves to other answers, messages and the client's own notes what is theirs", () => {
    const session = new Session()
      .asks("a", "shell")
      .file("a", "code")
      .file("shell", "data")
      .line({ type: "attachment", attachment: { type: "nested_memory", path: "/copy/CLAUDE.md", content: { content: FILES.prose.text } } }, truth("prose"))
      .line({ type: "user", message: { role: "user", content: FILES.styles.text } }, truth("styles"))
      .asks();
    expect(offBy(session.held("a"), truth("code"))).toBeLessThan(0.25);
  });

  it("leaves to the tools that came after the first call what is theirs, and nothing to the client's record of the prompt", () => {
    const tools = Array.from({ length: 12 }, (_, at) => ({
      name: `mcp__quiz__change_${at}`,
      listing: "0123456789abcdef",
      definition: {
        name: `mcp__quiz__change_${at}`,
        description: "Changes one question of a quiz that is open, or puts a new one after it. The class sees the change at once.",
        input_schema: { type: "object", properties: { quiz: { type: "string" }, place: { type: "number", description: "Where the question stands, from 1." } }, required: ["quiz"] },
      },
    }));
    const names = tools.map(({ name }) => name);
    const lessons = FILES.prose.text.slice(0, 5000);
    // Counted apart with the tokenizer of the fixtures, as the agent gets them.
    const counted = { tools: 1067, lessons: 1159 };
    const delta = { type: "deferred_tools_delta", addedNames: names, surfacedNames: names, addedLines: names, removedNames: [], surfacedDefinitions: tools };
    const session = new Session()
      .asks("a", "b")
      .file("a", "code")
      .file("b", "russian")
      .line({ type: "attachment", attachment: { type: "prompt_snapshot", systemPrompt: [FILES.prose.text], tools: [{ name: "Read", schema: { content: FILES.data.text } }] } })
      .line({ type: "attachment", attachment: delta }, counted.tools * 1.3)
      .line({ type: "attachment", attachment: { type: "mcp_instructions_delta", addedNames: ["quiz"], addedBlocks: [lessons], removedNames: [] } }, counted.lessons * 1.3)
      .line({ type: "attachment", attachment: { type: "budget_usd", used: 0.01, total: 1, remaining: 0.99 } }, 25)
      .asks();
    for (const [id, name] of [["a", "code"], ["b", "russian"]] as const)
      expect(offBy(session.held(id), truth(name)), id).toBeLessThan(0.15);
  });

  it("goes by the session's own measure where no request tells: the last answers, another model, words nobody wrote down", () => {
    const session = new Session().asks("a").file("a", "code").asks("b").file("b", "data").asks("c").file("c", "styles");
    session.model = "claude-haiku-4-5";
    session.asks("d").file("d", "prose").line({ type: "progress" }, 40_000).asks("e").file("e", "code");
    for (const [id, name] of [["c", "styles"], ["d", "prose"], ["e", "code"]] as const)
      expect(offBy(session.held(id), truth(name)), id).toBeLessThan(0.25);
  });

  it("counts an answer the client wrote twice once", () => {
    const session = new Session().asks("a", "b").file("a", "code");
    session.line({ ...session.lines.at(-1), uuid: "again" }).file("b", "code").asks();
    expect(session.held("a")?.tokens).toBeCloseTo(truth("code"));
    expect(session.held("b")?.tokens).toBeCloseTo(truth("code"));
  });

  it("leaves out a helper's own calls", () => {
    const session = new Session().asks("a").file("a", "code");
    session.line({ type: "user", isSidechain: true, message: { role: "user", content: [{ type: "tool_result", tool_use_id: "x", content: FILES.prose.text }] } }).asks();
    expect(session.held("x")).toBeUndefined();
    expect(session.held("a")?.tokens).toBeCloseTo(truth("code"));
  });
});

describe("what left the context", () => {
  it("is all that stood before a fold, and what came after is measured anew", () => {
    const session = new Session().asks("a").file("a", "code").asks().fold().asks("b").file("b", "code").asks();
    expect(session.held("a")?.out).toBe(true);
    expect(session.held("b")).toMatchObject({ out: false, tokens: expect.closeTo(truth("code")) });
  });

  it("is not what the fold kept, by name or by its two ends, nor what stands in the record again after it", () => {
    for (const how of ["names", "ends", "again"]) {
      const session = new Session().asks("a").file("a", "code").asks("b").file("b", "prose");
      const uuid = session.lastUuid;
      const again = session.lines.at(-1);
      session.asks();
      if (how === "names") session.fold({ preservedMessages: { anchorUuid: "s", uuids: [uuid] } });
      else if (how === "ends") session.fold({ preservedSegment: { headUuid: uuid, anchorUuid: "s", tailUuid: session.lastUuid } });
      else session.fold().line({ ...again, uuid: "again" });
      session.asks();
      expect([session.held("a")?.out, session.held("b")?.out], how).toEqual([true, false]);
      expect(offBy(session.held("b"), truth("prose")), how).toBeLessThan(0.01);
    }
  });

  it("is an answer the client put something short in place of, before a request took it in or later", () => {
    const replaced = (id: string) => ({ type: "content-replacement", replacements: [{ kind: "tool-result", toolUseId: id, replacement: "Saved to a file." }] });
    const session = new Session().asks("a", "b").file("a", "code").line(replaced("a"), 5 - truth("code")).file("b", "prose").asks("c");
    session.file("c", "data").line(replaced("b"), 5 - truth("prose")).asks();
    expect([session.held("a")?.out, session.held("b")?.out, session.held("c")?.out]).toEqual([true, true, false]);
    expect(offBy(session.held("b"), truth("prose"))).toBeLessThan(0.05);
    expect(offBy(session.held("c"), truth("data"))).toBeLessThan(0.25);
  });
});

describe("files of other kinds", () => {
  it("a picture takes what came in, alone, and what its size says, beside text or before a request took it in", () => {
    const session = new Session().asks("a").result("a", picture(PNG(1500, 1000)), 1600).asks("b", "c").file("b", "code");
    session.result("c", picture(PNG(1500, 1000)), 2000).asks("d").result("d", picture(PNG(750, 100)), 100);
    expect(session.held("a")?.tokens).toBeCloseTo(1600);
    expect(offBy(session.held("b"), truth("code"))).toBeLessThan(0.25);
    expect(offBy(session.held("c"), 2000)).toBeLessThan(0.25);
    expect(session.held("d")?.tokens).toBe(100);
  });

  it("a document takes what the text beside it leaves, and nobody knows before a request took it in", () => {
    const document = { type: "user", isMeta: true, message: { role: "user", content: [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: "JVBERi0=" } }] } };
    const session = new Session().asks("a").file("a", "code").asks("b", "c").result("b", "PDF file read: /copy/b.pdf (2MB)", 12);
    session.line(document, 30_000);
    expect(session.held("b")?.tokens).toBeNull();
    session.file("c", "code").asks();
    expect(offBy(session.held("b"), 30_000)).toBeLessThan(0.05);
    expect(offBy(session.held("c"), truth("code"))).toBeLessThan(0.05);
  });

  it("a file the client gives by itself is told by its path", () => {
    const session = new Session().asks("a").file("a", "code").asks().fold();
    const content = FILES.code.text.replace(/^\d+\t/gm, "");
    session.line({ type: "attachment", attachment: { type: "file", filename: "/copy/a.ts", content: { type: "text", file: { filePath: "/copy/a.ts", content } } } }, truth("code")).asks();
    const { given } = heldAnswers(session.lines);
    expect(given).toMatchObject([{ path: "/copy/a.ts", out: false }]);
    expect(offBy(given[0], truth("code"))).toBeLessThan(0.01);
  });
});

it("reads a picture's size from a PNG and a JPEG alone", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 17, 8, 0x03, 0xe8, 0x05, 0xdc, 3, 0, 0]);
  expect(pictureTokens(jpeg.toString("base64"))).toBe(2000);
  expect(pictureTokens(PNG(1500, 1000))).toBe(2000);
  expect(pictureTokens(PNG(9000, 9000))).toBe(4784);
  for (const data of ["", "R0lGODlh", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4]).toString("base64"), Buffer.alloc(40, 0xff).fill(0xd8, 1, 2).toString("base64")])
    expect(pictureTokens(data)).toBeUndefined();
});

it("weighs code, prose, data and other alphabets alike", () => {
  const weights = Object.values(FILES).map(({ text, tokens }) => weightOf(text) / tokens);
  expect(Math.max(...weights) / Math.min(...weights)).toBeLessThan(1.4);
});
