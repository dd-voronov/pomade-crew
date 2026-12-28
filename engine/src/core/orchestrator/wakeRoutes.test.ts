/**
 * Every wake of a task goes through `CrewSupervisor`'s hooks, where one of a
 * lead's crew turns to its lead (`crewRouting.ts`). A call that skips them, or
 * that names no task to route by, is listed here with what it is about; an
 * upgrade that brings another one fails until somebody has looked at it.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, it } from "vitest";

const CORE = fileURLToPath(new URL("..", import.meta.url));

/** By file, how many calls there are and why none of them is a crew task's news. */
const ALLOWED: Record<string, { past: number; unnamed: number; about: string }> = {
  "homeMove/wiring.ts": { past: 1, unnamed: 0, about: "space for a move to another computer" },
  "orchestrator/homeFirstmate.ts": { past: 3, unnamed: 0, about: "directions and the first mate's own seat" },
  "orchestrator/ownBatches.ts": { past: 5, unnamed: 0, about: "a project's batch of merges, which the first mate runs" },
  "services.ts": { past: 6, unnamed: 0, about: "the seat, the personal project, computers, steps in a terminal, knowledge" },
  "orchestrator/cardForgeSignIns.ts": { past: 0, unnamed: 1, about: "the Mac's sign-in at a git host" },
  "orchestrator/crewSteer.ts": { past: 0, unnamed: 1, about: "an ask for a secret of the first mate's own" },
  "orchestrator/crewSupervisor.ts": { past: 0, unnamed: 1, about: "all tasks at once, after an update" },
  "orchestrator/idleAccountHolds.ts": { past: 0, unnamed: 2, about: "an account, whatever tasks wait for it" },
  "orchestrator/starts.ts": { past: 0, unnamed: 1, about: "a project's list of computers" },
};

function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [path] : [];
  });
}

/** The calls in a source that go straight to the first mate, and those that name no task. */
function skips(text: string): { past: number; unnamed: number } {
  const found = { past: 0, unnamed: 0 };
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "notifyOp") {
      if (/firstmate/i.test(node.expression.expression.getText())) found.past += 1;
      else if (node.arguments.length < 3) found.unnamed += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile("source.ts", text, ts.ScriptTarget.Latest, true));
  return found;
}

it("tells a call past the routing point from one through it", () => {
  expect(skips('firstmate.notifyOp(w, "agent", id); this.host.notifyOp(w, "agent"); hooks.notifyOp(w, "agent", id);')).toEqual({ past: 1, unnamed: 1 });
});

it("lists every wake that skips the routing point or names no task", () => {
  const found = Object.fromEntries(
    sources(CORE).flatMap((path) => {
      const text = readFileSync(path, "utf8");
      if (!text.includes("notifyOp")) return [];
      const { past, unnamed } = skips(text);
      return past + unnamed > 0 ? [[relative(CORE, path), { past, unnamed }]] : [];
    }),
  );
  expect(found).toEqual(
    Object.fromEntries(Object.entries(ALLOWED).map(([file, { past, unnamed }]) => [file, { past, unnamed }])),
  );
});
