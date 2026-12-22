import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { checkPortedProcess } from "./check.ts";
import { diskFiles } from "./diskFiles.ts";
import { liftedExpression } from "./liftedWords.ts";
import type { FileSource, Finding } from "./records.ts";

const PIN = `${"a".repeat(40)}\n`;
const NOTICE = "MIT License\n\nCopyright (c) 2026 Example Labs\n";

const UPSTREAM = `import { helper } from "./helper.ts";
import type { Shape, Other } from "@shared/shape";

/** What a card is. */
export const GUIDE = "Infinitary shows a card; run infinitary-card-axi emit to show one.";

export const PARTS = [
  "A card leads with its answer.",
  \`A template
that spans lines\`,
];

export const SHOWN = helper(GUIDE);
export const HIDDEN = helper(PARTS[0] ?? "");

export type Named = Shape & { name: string };

export function nameOf(shape: Shape): string {
  return shape.name;
}

export function otherOf(other: Other): string {
  return other.id;
}
`;

const PORTED = UPSTREAM.replace(
  "Infinitary shows a card; run infinitary-card-axi emit",
  "Crew shows a card; run pomade-crew-card emit",
);

type Row = Record<string, unknown>;

function memory(files: Record<string, string | undefined>): FileSource {
  return {
    read: (path) => files[path],
    list: (dir) =>
      Object.keys(files)
        .filter((path) => files[path] !== undefined && path.startsWith(`${dir}/`))
        .sort(),
  };
}

/** A repo holding one ported file, with whatever a test changes. */
function repo(
  options: { row?: Row; ported?: string | undefined; exceptions?: Row[]; files?: Record<string, string | undefined> } = {},
): FileSource {
  const row = options.row ?? {};
  return memory({
    "upstream/infinitary/PIN": PIN,
    "upstream/infinitary/LICENSE": NOTICE,
    "upstream/infinitary/src/core/prompts/demo.ts": UPSTREAM,
    "src/process/ported/LICENSE": NOTICE,
    "src/process/ported/core/prompts/demo.ts": "ported" in options ? options.ported : PORTED,
    "src/process/manifest/demo.json": JSON.stringify({
      rows: [
        {
          upstream: "src/core/prompts/demo.ts",
          state: "ported",
          ported: "src/process/ported/core/prompts/demo.ts",
          ...row,
        },
      ],
    }),
    "src/process/exceptions/demo.json": JSON.stringify({ exceptions: options.exceptions ?? [] }),
    ...options.files,
  });
}

function messages(findings: readonly Finding[]): string[] {
  return findings.map((finding) => `${finding.file}${finding.line === undefined ? "" : `:${finding.line}`} ${finding.message}`);
}

const PORTED_PATH = "src/process/ported/core/prompts/demo.ts";

describe("the comparison check", () => {
  it("passes a port that differs only by words of the map", () => {
    expect(messages(checkPortedProcess(repo()))).toEqual([]);
  });

  it("fails an altered sentence, naming the ported file and line", () => {
    const findings = checkPortedProcess(repo({ ported: PORTED.replace("leads with its answer", "leads with its summary") }));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ file: PORTED_PATH, line: 8 });
    expect(findings[0]?.message).toContain("upstream src/core/prompts/demo.ts:8");
    expect(findings[0]?.message).toContain("leads with its summary");
  });

  it("fails a word of the map left unmapped", () => {
    const findings = checkPortedProcess(repo({ ported: UPSTREAM }));
    expect(findings).toMatchObject([{ file: PORTED_PATH, line: 5 }]);
  });

  it("fails a word replaced other than as the map says", () => {
    const findings = checkPortedProcess(repo({ ported: PORTED.replace("Crew shows", "Pomade shows") }));
    expect(findings).toMatchObject([{ file: PORTED_PATH, line: 5 }]);
  });

  it("fails a line added or removed", () => {
    expect(checkPortedProcess(repo({ ported: PORTED.replace("export const SHOWN", "// added\nexport const SHOWN") }))).toMatchObject([
      { file: PORTED_PATH, line: 13 },
    ]);
    expect(checkPortedProcess(repo({ ported: PORTED.replace("export const SHOWN = helper(GUIDE);\n", "") }))).toMatchObject([
      { file: PORTED_PATH, line: 13 },
    ]);
  });

  it("passes an exception and fails one that no longer matches", () => {
    const exception = {
      file: "src/core/prompts/demo.ts",
      upstream: "A card leads with its answer.",
      crew: "A card leads with its answer, in Crew's words.",
      reason: "Crew's own wording.",
    };
    const ported = PORTED.replace("A card leads with its answer.", exception.crew);
    expect(messages(checkPortedProcess(repo({ ported, exceptions: [exception] })))).toEqual([]);
    expect(messages(checkPortedProcess(repo({ ported, exceptions: [] })))).toHaveLength(1);
    const stale = checkPortedProcess(repo({ ported, exceptions: [{ ...exception, upstream: "A sentence no longer there." }] }));
    expect(messages(stale)[0]).toContain("found 0 times");
  });

  it("holds an exception for a file not yet ported only while it names the task that ports it", () => {
    const pending = {
      file: "src/core/pi/prompts.ts",
      upstream: "anchor",
      crew: "anchor and more",
      reason: "Crew's own sentence.",
    };
    expect(messages(checkPortedProcess(repo({ exceptions: [{ ...pending, waitsFor: "T-002" }] })))).toEqual([]);
    expect(messages(checkPortedProcess(repo({ exceptions: [pending] })))[0]).toContain('"waitsFor"');
    const ported = { ...pending, file: "src/core/prompts/demo.ts", upstream: "A card leads", crew: "A card opens", waitsFor: "T-002" };
    const findings = checkPortedProcess(repo({ ported: PORTED.replace("A card leads", "A card opens"), exceptions: [ported] }));
    expect(messages(findings)).toEqual([expect.stringContaining('"waitsFor" T-002 goes')]);
  });

  it("fails a manifest row whose ported file or upstream copy is missing", () => {
    expect(messages(checkPortedProcess(repo({ ported: undefined })))).toEqual([
      expect.stringContaining("the ported file src/process/ported/core/prompts/demo.ts is missing"),
    ]);
    const noCopy = checkPortedProcess(repo({ files: { "upstream/infinitary/src/core/prompts/demo.ts": undefined } }));
    expect(messages(noCopy)).toEqual([expect.stringContaining("the upstream copy upstream/infinitary/src/core/prompts/demo.ts is missing")]);
  });

  it("fails an upstream copy with no manifest row", () => {
    const findings = checkPortedProcess(repo({ files: { "upstream/infinitary/src/core/prompts/extra.ts": "export const X = 1;\n" } }));
    expect(findings).toEqual([{ file: "upstream/infinitary/src/core/prompts/extra.ts", message: "upstream copy with no manifest row" }]);
  });

  it("fails a file in a ported root that no row names, and a root without the MIT notice", () => {
    const stray = checkPortedProcess(repo({ files: { "src/process/ported/core/extra.ts": "export {};\n" } }));
    expect(messages(stray)).toEqual(["src/process/ported/core/extra.ts file in a ported root that no manifest row names"]);
    const noNotice = checkPortedProcess(repo({ files: { "src/process/ported/LICENSE": undefined } }));
    expect(messages(noNotice)[0]).toContain("Infinitary's MIT notice");
  });

  it("fails a ported file away from the path that mirrors its upstream one", () => {
    const findings = checkPortedProcess(
      repo({ row: { ported: "src/process/ported/demo.ts" }, files: { "src/process/ported/demo.ts": PORTED } }),
    );
    expect(messages(findings)).toContain(
      "src/process/manifest/demo.json src/core/prompts/demo.ts is ported at src/process/ported/core/prompts/demo.ts, not src/process/ported/demo.ts",
    );
  });

  it("fails a malformed row: a waiting or not-ported row needs its reason, a ported one its file", () => {
    const findings = checkPortedProcess(
      memory({
        "upstream/infinitary/PIN": PIN,
        "upstream/infinitary/LICENSE": NOTICE,
        "src/process/manifest/demo.json": JSON.stringify({
          rows: [
            { upstream: "src/a.ts", state: "waiting" },
            { upstream: "src/b.ts", state: "ported" },
            { upstream: "src/c.ts", state: "not-ported", reason: "Not Crew's.", ported: "src/process/ported/c.ts" },
            { upstream: "src/c.ts", state: "gone" },
          ],
        }),
      }),
    );
    expect(messages(findings)).toEqual([
      expect.stringContaining("a waiting row gives its reason"),
      expect.stringContaining("a ported row names its ported file"),
      expect.stringContaining("a not-ported row has no ported file"),
      expect.stringContaining('needs "upstream" and a "state"'),
    ]);
  });
});

describe("plumbing", () => {
  const importSwap = {
    upstream: ['import { helper } from "./helper.ts";'],
    ported: ['import { helper } from "../../../local/helper.ts";'],
    why: "helper is mechanism, served by a local stand-in.",
  };

  it("passes a declared import line swapped for a local stand-in's", () => {
    const ported = PORTED.replace('"./helper.ts"', '"../../../local/helper.ts"');
    expect(messages(checkPortedProcess(repo({ row: { plumbing: [importSwap] }, ported })))).toEqual([]);
  });

  it("fails an import line changed without a declaration", () => {
    const ported = PORTED.replace('"./helper.ts"', '"../../../local/helper.ts"');
    expect(checkPortedProcess(repo({ ported }))).toMatchObject([{ file: PORTED_PATH, line: 1 }]);
  });

  it("passes a type-only line replaced", () => {
    const entry = {
      upstream: ["export type Named = Shape & { name: string };"],
      ported: ["export type Named = Shape;"],
      why: "a local type",
    };
    const ported = PORTED.replace("export type Named = Shape & { name: string };", "export type Named = Shape;");
    expect(messages(checkPortedProcess(repo({ row: { plumbing: [entry] }, ported })))).toEqual([]);
  });

  it("never accepts a changed sentence as plumbing", () => {
    const entry = { upstream: ['  "A card leads with its answer.",'], ported: ['  "A card leads with its summary.",'], why: "disguised" };
    const ported = PORTED.replace("leads with its answer", "leads with its summary");
    const findings = messages(checkPortedProcess(repo({ row: { plumbing: [entry] }, ported })));
    expect(findings).toEqual([expect.stringContaining("plumbing replaces upstream line 8, which is not a string-free import")]);
  });

  it("never accepts a line inside a template as plumbing", () => {
    const entry = { upstream: ["that spans lines`,"], ported: ["that spans other lines`,"], why: "disguised" };
    const ported = PORTED.replace("that spans lines", "that spans other lines");
    expect(messages(checkPortedProcess(repo({ row: { plumbing: [entry] }, ported })))[0]).toContain("upstream line 10");
  });

  it("never accepts code that picks a different text as plumbing", () => {
    const entry = { upstream: ["export const SHOWN = helper(GUIDE);"], ported: ["export const SHOWN = helper(PARTS[1] ?? GUIDE);"], why: "disguised" };
    const ported = PORTED.replace("export const SHOWN = helper(GUIDE);", "export const SHOWN = helper(PARTS[1] ?? GUIDE);");
    expect(messages(checkPortedProcess(repo({ row: { plumbing: [entry] }, ported })))[0]).toContain("upstream line 13");
  });

  it("never accepts an import swapped for a line that carries a string", () => {
    const entry = { upstream: importSwap.upstream, ported: ['const helper = (text: string): string => `${text} Ask the captain first.`;'], why: "disguised" };
    const ported = PORTED.replace('import { helper } from "./helper.ts";', entry.ported[0] ?? "");
    expect(messages(checkPortedProcess(repo({ row: { plumbing: [entry] }, ported })))).toEqual([
      expect.stringContaining(`${PORTED_PATH}:1 plumbing line is not a string-free import`),
    ]);
  });

  it("fails a declaration that matches nowhere", () => {
    const entry = { ...importSwap, upstream: ['import { gone } from "./gone.ts";'] };
    expect(messages(checkPortedProcess(repo({ row: { plumbing: [entry] } })))[0]).toContain("found 0 times");
  });
});

describe("cuts", () => {
  it("passes whole statements cut", () => {
    const cut = { lines: [[14, 14], [21, 24]], why: "Not read by an agent." };
    const ported = PORTED.replace('export const HIDDEN = helper(PARTS[0] ?? "");\n', "").replace(
      /\n\nexport function otherOf[^}]*\}\n$/,
      "\n",
    );
    expect(messages(checkPortedProcess(repo({ row: { cut }, ported })))).toEqual([]);
  });

  it("passes string-free member lines of an import cut", () => {
    const upstream = 'import {\n  helper,\n  other,\n} from "./helper.ts";\n\nexport const A = helper("Say it once.");\n';
    const files = { "upstream/infinitary/src/core/prompts/demo.ts": upstream };
    const ported = upstream.replace("  other,\n", "");
    const cut = { lines: [[3, 3]], why: "other is not used." };
    expect(messages(checkPortedProcess(repo({ row: { cut }, ported, files })))).toEqual([]);
  });

  it("fails a cut that takes part of a statement", () => {
    const cut = { lines: [[8, 8]], why: "Drop a sentence." };
    const ported = PORTED.replace('  "A card leads with its answer.",\n', "");
    expect(messages(checkPortedProcess(repo({ row: { cut }, ported })))[0]).toContain(
      "the cut takes part of the statement at upstream lines 7-11",
    );
  });

  it("fails a cut of a plain file", () => {
    const findings = checkPortedProcess(
      memory({
        "upstream/infinitary/resources/runbooks/demo.md": "# Demo\n",
        "resources/process/LICENSE": NOTICE,
        "upstream/infinitary/PIN": PIN,
        "upstream/infinitary/LICENSE": NOTICE,
        "resources/process/runbooks/demo.md": "# Demo\n",
        "src/process/manifest/demo.json": JSON.stringify({
          rows: [
            {
              upstream: "resources/runbooks/demo.md",
              state: "ported",
              ported: "resources/process/runbooks/demo.md",
              cut: { lines: [[1, 1]], why: "No title." },
            },
          ],
        }),
      }),
    );
    expect(messages(findings)).toEqual([expect.stringContaining("a plain file takes no cut, plumbing, tools or words")]);
  });

  it("passes a plain file ported under the resources root", () => {
    const findings = checkPortedProcess(
      memory({
        "upstream/infinitary/PIN": PIN,
        "upstream/infinitary/LICENSE": NOTICE,
        "upstream/infinitary/resources/runbooks/demo.md": "# Demo\n\nRun infinitary-task-axi report when done.\n",
        "resources/process/LICENSE": NOTICE,
        "resources/process/runbooks/demo.md": "# Demo\n\nRun pomade-crew-task report when done.\n",
        "src/process/manifest/demo.json": JSON.stringify({
          rows: [{ upstream: "resources/runbooks/demo.md", state: "ported", ported: "resources/process/runbooks/demo.md" }],
        }),
      }),
    );
    expect(messages(findings)).toEqual([]);
  });

  it("fails a cut outside the file", () => {
    const cut = { lines: [[30, 40]], why: "Out of range." };
    expect(messages(checkPortedProcess(repo({ row: { cut } })))[0]).toContain("is not inside the file");
  });
});

describe("the repo's ported card contract", () => {
  const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
  const disk = diskFiles(repoRoot);
  const path = "src/process/ported/core/prompts/cardContract.ts";

  it("fails when one word of a sentence an agent reads changes, naming the file and line", () => {
    const text = disk.read(path) ?? "";
    const altered = text.replace("A card leads with its answer: one sentence in the open.", "A card leads with its answer: two sentences in the open.");
    expect(altered).not.toBe(text);
    const findings = checkPortedProcess({ read: (file) => (file === path ? altered : disk.read(file)), list: disk.list });
    const line = text.slice(0, text.indexOf("A card leads with its answer:")).split("\n").length;
    expect(findings).toMatchObject([{ file: path, line }]);
    expect(findings[0]?.message).toContain("two sentences in the open");
  });
});

describe("tool data", () => {
  const TOOLS_PATH = "src/core/pi/demoTools.ts";
  const TOOLS_PORTED = "src/process/ported/core/pi/demoTools.ts";
  const TOOLS_UPSTREAM = `import { Type } from "typebox";
import { boundTool } from "../session/tools";

export const DEMO_DESCRIPTION = "Infinitary reads the demo.";

export function demoToolFor(mode?: string) {
  return boundTool({
    name: "demo_tool",
    label: "Demo",
    description: \`\${DEMO_DESCRIPTION} Mode \${mode ?? "tools"}.\`,
    parameters: Type.Object({
      text: Type.String({ description: "What to say, in a few words" }),
    }),
    run: async (params) => ({ text: params.text }),
  });
}

export function otherTool() {
  const local = "a local word";
  return boundTool({
    name: "other_tool",
    label: "Other",
    description: local,
    parameters: Type.Object({}),
    run: async () => ({ text: "" }),
  });
}
`;
  const TOOLS_PORTED_TEXT = `import { Type } from "../../../local/typebox.ts";

export const DEMO_DESCRIPTION = "Crew reads the demo.";


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 7
  (mode?: string) => ({
    name: "demo_tool",
    label: "Demo",
    description: \`\${DEMO_DESCRIPTION} Mode \${mode ?? "tools"}.\`,
    parameters: Type.Object({
      text: Type.String({ description: "What to say, in a few words" }),
    }),
  }),
];
`;
  const TOOLS_ROW: Row = {
    upstream: TOOLS_PATH,
    state: "ported",
    ported: TOOLS_PORTED,
    cut: { lines: [[2, 2], [6, 27]], why: "The declarations bind the code that runs them." },
    plumbing: [{ upstream: ['import { Type } from "typebox";'], ported: ['import { Type } from "../../../local/typebox.ts";'], why: "A stand-in." }],
    tools: { why: "The tools' words reach an agent.", leave: [{ line: 20, why: "Its words are a local of the code around it." }] },
  };

  function toolsRepo(options: { row?: Row; ported?: string; exceptions?: Row[] } = {}): FileSource {
    return memory({
      "upstream/infinitary/PIN": PIN,
      "upstream/infinitary/LICENSE": NOTICE,
      [`upstream/infinitary/${TOOLS_PATH}`]: TOOLS_UPSTREAM,
      "src/process/ported/LICENSE": NOTICE,
      [TOOLS_PORTED]: options.ported ?? TOOLS_PORTED_TEXT,
      "src/process/manifest/tools.json": JSON.stringify({ rows: [{ ...TOOLS_ROW, ...options.row }] }),
      "src/process/exceptions/tools.json": JSON.stringify({ exceptions: options.exceptions ?? [] }),
    });
  }

  it("passes each tool's name, label, description and parameters copied whole, through the word map", () => {
    expect(messages(checkPortedProcess(toolsRepo()))).toEqual([]);
  });

  it("fails an altered sentence of a tool's parameters, naming the ported line and its upstream one", () => {
    const findings = checkPortedProcess(toolsRepo({ ported: TOOLS_PORTED_TEXT.replace("in a few words", "in many words") }));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ file: TOOLS_PORTED, line: 15 });
    expect(findings[0]?.message).toContain("upstream src/core/pi/demoTools.ts:12");
    expect(findings[0]?.message).toContain("in many words");
  });

  it("fails an altered description, a reindented line and a dropped field", () => {
    const altered = TOOLS_PORTED_TEXT.replace("Mode ${mode", "Words ${mode");
    expect(checkPortedProcess(toolsRepo({ ported: altered }))).toMatchObject([{ file: TOOLS_PORTED, line: 13 }]);
    const reindented = TOOLS_PORTED_TEXT.replace('    label: "Demo",', '  label: "Demo",');
    expect(checkPortedProcess(toolsRepo({ ported: reindented }))).toMatchObject([{ file: TOOLS_PORTED, line: 12 }]);
    const dropped = TOOLS_PORTED_TEXT.replace('    label: "Demo",\n', "");
    expect(checkPortedProcess(toolsRepo({ ported: dropped }))).toMatchObject([{ file: TOOLS_PORTED, line: 12 }]);
  });

  it("fails a tool added to the data that upstream does not declare", () => {
    const added = TOOLS_PORTED_TEXT.replace("];\n", '  { name: "extra", label: "Extra", description: "Said by Crew.", parameters: Type.Object({}) },\n];\n');
    expect(checkPortedProcess(toolsRepo({ ported: added }))).toMatchObject([{ file: TOOLS_PORTED, line: 18 }]);
  });

  it("passes an exception inside a tool's words, and only through the exceptions list", () => {
    const exception = { file: TOOLS_PATH, upstream: "What to say, in a few words", crew: "What to say, briefly", reason: "Crew's own wording." };
    const ported = TOOLS_PORTED_TEXT.replace("What to say, in a few words", "What to say, briefly");
    expect(messages(checkPortedProcess(toolsRepo({ ported, exceptions: [exception] })))).toEqual([]);
  });

  it("fails a tool whose words read a local of the code around it, unless the row leaves it out", () => {
    const findings = messages(checkPortedProcess(toolsRepo({ row: { tools: { why: "All of them." } } })));
    expect(findings).toContain(
      "src/process/manifest/tools.json:20 src/core/pi/demoTools.ts: the tool declared at upstream line 20: its description reads local, which the code around it declares",
    );
  });

  it("fails a tool declared in a statement the cut keeps", () => {
    const findings = messages(checkPortedProcess(toolsRepo({ row: { cut: { lines: [[2, 2], [18, 27]], why: "Only the other." } } })));
    expect(findings).toEqual([expect.stringContaining("lies in the statement at lines 6-16, which the cut keeps")]);
  });

  it("fails a leave that names no tool's line, and tool data on a plain file", () => {
    const findings = messages(checkPortedProcess(toolsRepo({ row: { tools: { why: "Some.", leave: [{ line: 20, why: "Local." }, { line: 3, why: "None." }] } } })));
    expect(findings).toEqual([expect.stringContaining('"leave" names upstream line 3, where no tool is declared')]);
    const plain = checkPortedProcess(
      memory({
        "upstream/infinitary/PIN": PIN,
        "upstream/infinitary/LICENSE": NOTICE,
        "upstream/infinitary/resources/runbooks/demo.md": "# Demo\n",
        "resources/process/LICENSE": NOTICE,
        "resources/process/runbooks/demo.md": "# Demo\n",
        "src/process/manifest/demo.json": JSON.stringify({
          rows: [{ upstream: "resources/runbooks/demo.md", state: "ported", ported: "resources/process/runbooks/demo.md", tools: { why: "None." } }],
        }),
      }),
    );
    expect(messages(plain)).toEqual([expect.stringContaining("a plain file takes no cut, plumbing, tools or words")]);
  });

  it("fails a declaration with a field that is neither data nor what runs it", () => {
    const upstream = TOOLS_UPSTREAM.replace("    run: async (params)", "    hint: \"Say it once.\",\n    run: async (params)");
    const files = memory({
      "upstream/infinitary/PIN": PIN,
      "upstream/infinitary/LICENSE": NOTICE,
      [`upstream/infinitary/${TOOLS_PATH}`]: upstream,
      "src/process/ported/LICENSE": NOTICE,
      [TOOLS_PORTED]: TOOLS_PORTED_TEXT,
      "src/process/manifest/tools.json": JSON.stringify({ rows: [{ ...TOOLS_ROW, cut: { lines: [[2, 2], [6, 28]], why: "As before." }, tools: { why: "W.", leave: [{ line: 21, why: "Local." }] } }] }),
    });
    expect(messages(checkPortedProcess(files))).toContain(
      "src/process/manifest/tools.json:7 src/core/pi/demoTools.ts: the tool declared at upstream line 7: its field hint is neither data nor what runs it",
    );
  });
});

describe("the lifted words", () => {
  const WORDS_PATH = "src/core/orchestrator/demoLadder.ts";
  const WORDS_PORTED = "src/process/ported/core/orchestrator/demoLadder.ts";
  const WORDS_UPSTREAM = [
    'import { roundWords } from "@shared/vocabulary";',
    "",
    "export class DemoLadder {",
    "  nudge(task: { key: string }, count: number): void {",
    "    this.host.note(",
    "      task.key,",
    "      count > 1",
    "        ? `Nudged ${task.key} again: Infinitary waits ${roundWords(count)}.`",
    '        : "Nudged once.",',
    "    );",
    "    this.host.say(`Reason: ${this.reason}`);",
    "  }",
    "}",
    "",
  ].join("\n");
  const WORDS_PORTED_TEXT = [
    'import { roundWords } from "@shared/vocabulary";',
    "",
    "",
    "// The words this file writes inline in its mechanism, as data: each one the upstream expression",
    '// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").',
    "export const PORTED_WORDS = {",
    "  // upstream line 7",
    "  nudgeNote: ({ task, count }: { task: { key: string }; count: number }) =>",
    "      count > 1",
    "        ? `Nudged ${task.key} again: Crew waits ${roundWords(count)}.`",
    '        : "Nudged once.",',
    "};",
    "",
  ].join("\n");
  const WORDS_ROW: Row = {
    upstream: WORDS_PATH,
    state: "ported",
    ported: WORDS_PORTED,
    cut: { lines: [[3, 13]], why: "The ladder is mechanism." },
    words: {
      why: "The nudge's note reaches an agent.",
      lift: [{ name: "nudgeNote", line: 7, inputs: ["task: { key: string }", "count: number"] }],
    },
  };

  function wordsRepo(options: { row?: Row; ported?: string } = {}): FileSource {
    return memory({
      "upstream/infinitary/PIN": PIN,
      "upstream/infinitary/LICENSE": NOTICE,
      [`upstream/infinitary/${WORDS_PATH}`]: WORDS_UPSTREAM,
      "src/process/ported/LICENSE": NOTICE,
      [WORDS_PORTED]: options.ported ?? WORDS_PORTED_TEXT,
      "src/process/manifest/words.json": JSON.stringify({ rows: [{ ...WORDS_ROW, ...options.row }] }),
    });
  }

  const lift = (entry: Row): Row => ({ words: { why: "W.", lift: [entry] } });

  it("passes a text lifted whole from the code around it, a function of what it reads, through the word map", () => {
    expect(messages(checkPortedProcess(wordsRepo()))).toEqual([]);
  });

  it("fails an altered sentence of a lifted text, naming the ported line and its upstream one", () => {
    const findings = checkPortedProcess(wordsRepo({ ported: WORDS_PORTED_TEXT.replace("Nudged once.", "Nudged one time.") }));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ file: WORDS_PORTED, line: 11 });
    expect(findings[0]?.message).toContain(`upstream ${WORDS_PATH}:9`);
  });

  it("fails a lifted text that reads a local its inputs do not name, or names an input it never reads", () => {
    const unnamed = messages(checkPortedProcess(wordsRepo({ row: lift({ name: "nudgeNote", line: 7, inputs: ["count: number"] }) }))).join("\n");
    expect(unnamed).toContain("it reads task, which the code around it declares and its inputs do not name");
    const unread = messages(
      checkPortedProcess(wordsRepo({ row: lift({ name: "nudgeNote", line: 7, inputs: ["task: { key: string }", "count: number", "extra: number"] }) })),
    ).join("\n");
    expect(unread).toContain("its input extra is never read");
  });

  it("fails a text that reads this, an input type carrying a string, and a line where no text starts", () => {
    const self = messages(checkPortedProcess(wordsRepo({ row: lift({ name: "reason", line: 11 }) }))).join("\n");
    expect(self).toContain("it reads this, the state of the object around it");
    const typed = messages(
      checkPortedProcess(wordsRepo({ row: lift({ name: "nudgeNote", line: 7, inputs: ["task: { key: \"QL-1\" }", "count: number"] }) })),
    ).join("\n");
    expect(typed).toContain("carries a string, a template or a comment");
    const none = messages(checkPortedProcess(wordsRepo({ row: lift({ name: "nothing", line: 2 }) }))).join("\n");
    expect(none).toContain("no expression that words a text starts on upstream line 2");
  });

  it("takes, of several texts starting on one line, the one that reads the inputs", () => {
    const text = 'export function demo(ref: string) {\n  return { effect: "refused", refusal: `Nothing is filed as ${ref}.` };\n}\n';
    const lifted = liftedExpression(WORDS_PATH, text, { name: "notFiled", line: 2, inputs: ["ref: string"] });
    expect(lifted.problems).toEqual([]);
    expect(lifted.lines[0]?.text.trim()).toBe("`Nothing is filed as ${ref}.`");
  });

  it("fails a lifted text whose statement the cut keeps", () => {
    const findings = messages(checkPortedProcess(wordsRepo({ row: { cut: { lines: [[3, 3]], why: "Only the opening." } } })));
    expect(findings.join("\n")).toContain("lies in the statement at lines 3-13, which the cut keeps");
  });
});
