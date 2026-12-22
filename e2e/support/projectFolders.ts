// What Pomade does on disk when Crew has it create a project, and a stop of Crew's backend at that moment. The kit's fake
// Pomade creates the project in its own file tree alone and runs no git.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import type { FakeHost } from "pomade-kit/fake-host";

export type ProjectCalls = {
  /** How often Crew's backend asked for a project. */
  asked: number;
  /** The next such call stops the backend: before Pomade has it, or once the project is made and before Crew hears so. */
  stopAt?: "asked" | "made" | undefined;
};

type Message = { type?: string; id?: unknown; method?: string; ok?: boolean; params?: { name?: unknown; folder?: { new?: string } } };

export function withProjectFolders(fake: FakeHost, workspace: string, calls: ProjectCalls, stop: () => void): FakeHost {
  const attach = fake.attach.bind(fake);
  const git = (root: string, ...args: string[]): void => void execFileSync("git", ["-C", root, "-c", "user.name=Nora", "-c", "user.email=nora@example.com", ...args]);
  /** Before Crew hears of the project at all, as with Pomade. */
  const makeFolders = (): void => {
    for (const { root, message } of fake.startedRepos) {
      const folder = join(workspace, root);
      if (existsSync(join(folder, ".git"))) continue;
      mkdirSync(folder, { recursive: true });
      git(folder, "init", "-q", "-b", "main");
      git(folder, "add", ".");
      git(folder, "commit", "-q", "--allow-empty", "-m", message);
    }
  };
  fake.attach = (post, open) => {
    const made = new Map<unknown, string | undefined>();
    const frame = attach((message) => {
      makeFolders();
      const { type, id, ok } = message as Message;
      if (type === "result" && made.has(id)) {
        const folder = made.get(id);
        if (ok === true && folder !== undefined) mkdirSync(join(workspace, folder), { recursive: true });
        if (ok === true && calls.stopAt === "made") {
          calls.stopAt = undefined;
          return stop();
        }
      }
      post(message);
    }, open);
    if (open?.surface !== "backend") return frame;
    const receive = frame.receive.bind(frame);
    return Object.assign(frame, {
      receive(data: unknown) {
        const { type, id, method, params } = data as Message;
        // With no name it is the question whether Pomade knows the call.
        if (type === "call" && method === "project.create" && params?.name !== undefined) {
          calls.asked += 1;
          if (calls.stopAt === "asked") {
            calls.stopAt = undefined;
            return stop();
          }
          made.set(id, params.folder?.new);
        }
        receive(data);
      },
    });
  };
  return fake;
}
