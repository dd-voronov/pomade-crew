// The index entries of the words on standing directions: the list an agent is given, and what a change of it answers.

import { PORTED_WORDS as DIRECTIONS, renderDirections } from "../ported/core/knowledge/directions.ts";
import { DIRECTION_REFUSED, PORTED_WORDS as CITED } from "../ported/core/orchestrator/captainOverrides.ts";
import { PORTED_WORDS as ACTIONS } from "../ported/shared/actions.ts";
import type { WordEntry } from "./types.ts";

const ID = "d:d-1a2b3c4d";
const DIRECTION = { scopeName: "QuizLab" };
const ROWS = [
  { id: "d-1a2b3c4d", text: "Ask before you add a dependency.", scope: "group", scopeName: "This group", origin: "captain-turn", authority: "instruction", heard: { from: "card" as const, card: "card-7-flour" } },
  { id: "d-5e6f7a8b", text: "Run the slow tests last.", scope: "quizlab", scopeName: "QuizLab", origin: "firstmate", authority: "guidance" },
];

type Row = [name: string, occasion: string, render: () => string];
const inFile = (module: string, rows: readonly Row[]): WordEntry[] =>
  rows.map(([name, occasion, render]) => ({ name: `PORTED_WORDS.${name}`, module, receiver: "first mate", occasion, step: 5, render }));

export const DIRECTION_ENTRIES: readonly WordEntry[] = [
  {
    name: "renderDirections",
    module: "core/knowledge/directions.ts",
    receiver: "first mate or crewmate",
    occasion: "A crewmate starts, or the standing directions changed since its last turn.",
    step: 5,
    render: () => [renderDirections(ROWS) ?? "", renderDirections([]) ?? ""],
  },
  {
    name: "DIRECTION_REFUSED",
    module: "core/orchestrator/captainOverrides.ts",
    receiver: "first mate",
    occasion: "A direction names a source that does not hold: the start of the refusal.",
    step: 5,
    render: () => DIRECTION_REFUSED,
  },
  ...inFile("core/knowledge/directions.ts", [
    ["startsSeveral", "A change names a direction by a start several have.", () => DIRECTIONS.startsSeveral({ bare: "d-1a2b3c", named: [{ id: "d-1a2b3c4d" }, { id: "d-1a2b3c5e" }] })],
    ["missing", "A change names a direction there is not.", () => DIRECTIONS.missing({ bare: "d-1a2b3c4d" })],
    ["exists", "A direction with these words is there already.", () => DIRECTIONS.exists()],
    ["widens", "A direction is to reach every group on the first mate's own idea.", () => DIRECTIONS.widens({ id: "d-1a2b3c4d" })],
  ]),
  ...inFile("shared/actions.ts", [
    ["directionLine", "The first mate asks for the help of the direction command.", () => ACTIONS.directionLine()],
    ["savedUnheard", "A direction was added with no source.", () => ACTIONS.savedUnheard({ id: ID, direction: DIRECTION })],
    ["revisedUnheard", "A new direction was replaced with no source.", () => ACTIONS.revisedUnheard({ id: ID, direction: DIRECTION })],
  ]),
  ...inFile("core/orchestrator/captainOverrides.ts", [
    ["mergeClick", "A direction names a card on which the captain only pressed Merge.", () => CITED.mergeClick()],
    ["noCard", "A direction names a card there is not.", () => CITED.noCard({ cited: "card-7-flour" })],
    ["silentCard", "A direction names a card the captain has not answered.", () => CITED.silentCard({ title: "Which flour?" })],
  ]),
];
