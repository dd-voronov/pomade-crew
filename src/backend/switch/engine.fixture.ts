// A stand-in for the engine's build (`dist/engine/entry.mjs`) that keeps its Group Leader's conversations in its data
// folder, as the engine does over its ends. `holding.json` there says who holds a switch.

import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { EngineCode } from "../../engine/contract.ts";
import { fakeEngine, NOBODY } from "../engine/engineCards.fixture.ts";
import { whenThere } from "../taskFiles.ts";

type Mate = { present?: string; past: string[]; told: Record<string, string[]> };
const read = <T>(file: string, otherwise: T): T => JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? JSON.stringify(otherwise)) as T;

export const startEngine: EngineCode["startEngine"] = ({ dataDir, claudeFolder, restartHold }) => {
  mkdirSync(dataDir, { recursive: true });
  const file = join(dataDir, "mate.json");
  const mate = (): Mate => read<Mate>(file, { past: [], told: {} });
  const put = (fields: Partial<Mate>): void => writeFileSync(file, JSON.stringify({ ...mate(), ...fields }));
  const { engine } = fakeEngine().running;
  const heard = new Set<(channel: string, payload: unknown) => void>();
  restartHold?.begin(["firstmate"]);
  return Promise.resolve({
    ...engine,
    facts: () => ({ models: 1, openTasks: 0, openCards: 0 }),
    task: () => undefined,
    note: () => {},
    onNews(hear) {
      heard.add(hear);
      return () => heard.delete(hear);
    },
    holding: () => read(join(dataDir, "holding.json"), NOBODY),
    records: { ...engine.records, task: (id) => ({ id, key: "QUIZ-7", title: "Add a score" }) as ReturnType<typeof engine.records.task> },
    sessions: {
      ...engine.sessions,
      mate: {
        ...engine.sessions.mate,
        present: () => mate().present,
        past: () => mate().past.map((id) => ({ id, startedAt: 1, endedAt: 2, about: mate().told[id]?.[0] ?? "" })),
        fresh() {
          const { present, past } = mate();
          writeFileSync(file, JSON.stringify({ past: [...past, ...(present === undefined ? [] : [present])], told: mate().told }));
          return Promise.resolve(true);
        },
      },
    },
    ask(request, args) {
      if (request === "inf:conversation:last-turn") return Promise.resolve(null);
      if (request !== "inf:converse") return engine.ask(request, args);
      const { present = randomUUID(), told } = mate();
      const text = String(args[0]);
      put({ present, told: { ...told, [present]: [...(told[present] ?? []), text] } });
      const folder = join(claudeFolder, "projects/-ws");
      mkdirSync(folder, { recursive: true });
      appendFileSync(join(folder, `${present}.jsonl`), `${JSON.stringify({ type: "user", cwd: dataDir, timestamp: new Date().toISOString(), message: { role: "user", content: text } })}\n`);
      for (const hear of heard) hear("inf:event", { taskId: "firstmate" });
      return Promise.resolve({ ok: true });
    },
    stop: () => Promise.resolve(),
  });
};

export const openLogin: EngineCode["openLogin"] = () => ({ read: () => Promise.resolve({ email: "user@example.com" } as never), signIn: () => Promise.resolve(), signOut: () => Promise.resolve() });
