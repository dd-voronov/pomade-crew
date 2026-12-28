// The lock is tried with the real `sandbox-exec`: each way out of the place that is known, and the work that has to go on.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { EngineSpecialistPlace } from "../../engine/contract.ts";
import { type SpecialistLock, specialistLock } from "./specialistLock.ts";

let workspace = "";
let closed: string[] = [];
let server: Server | undefined;
let asked = 0;

beforeEach(() => {
  workspace = realpathSync(mkdtempSync(join(tmpdir(), "crew-specialist-lock-")));
  closed = [];
  asked = 0;
  write("Projects/quiz/private/tax/letter.md", "Dear Nora");
  write("Projects/quiz/src/index.ts", "export {};");
  write("Projects/shop/readme.md", "the shop");
  mkdirSync(join(workspace, "temp"));
});
afterEach(async () => {
  await new Promise((done) => (server ? server.close(done) : done(undefined)));
  server = undefined;
  rmSync(workspace, { recursive: true, force: true });
});

const at = (way: string): string => join(workspace, way);
const write = (way: string, text: string): void => {
  mkdirSync(dirname(at(way)), { recursive: true });
  writeFileSync(at(way), text);
};
const read = (way: string): string => readFileSync(at(way), "utf8");
const locked = (platform: NodeJS.Platform = "darwin"): SpecialistLock => specialistLock({ workspace, state: at("state"), closed: () => closed, platform });
const place = (way: string, where: EngineSpecialistPlace["where"]): EngineSpecialistPlace => ({ task: "t1", cwd: at(way), where, own: [at("temp")] });
/** Runs a command as the client's shell program does, and gives its exit code and all it said. */
const run = (where: EngineSpecialistPlace, command: string): { code: number | null; said: string } => {
  const file = locked().shell(where);
  if (!file) throw new Error("no profile");
  const { status, stdout, stderr } = spawnSync("/usr/bin/sandbox-exec", ["-f", file, "/bin/sh", "-c", command], { cwd: where.cwd, encoding: "utf8", env: { ...process.env, TMPDIR: at("temp"), GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "maintenance.auto", GIT_CONFIG_VALUE_0: "false" } });
  return { code: status, said: `${stdout}${stderr}` };
};
const git = (way: string, ...args: string[]): string => execFileSync("git", ["-c", "user.name=Nora", "-c", "user.email=nora@example.com", ...args], { cwd: at(way), encoding: "utf8" }).trim();
const repository = (way: string): void => {
  git(way, "init", "-q", "-b", "main");
  git(way, "config", "user.name", "Nora");
  git(way, "config", "user.email", "nora@example.com");
  git(way, "add", ".");
  git(way, "commit", "-q", "-m", "First");
};
const listen = async (): Promise<string> => {
  server = createServer((_request, response) => {
    asked += 1;
    response.end("ok");
  });
  await new Promise<void>((up) => server?.listen(0, "127.0.0.1", up));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

describe.runIf(process.platform === "darwin")("a command of a specialist", () => {
  const folder = place.bind(undefined, "Projects/quiz/private", "folder");

  it("reads what it likes, and writes in its place and its temporary folder", () => {
    expect(run(folder(), "cat ../src/index.ts && echo one > tax/new.md && mkdir more && echo two > more/a.md && echo three >> tax/letter.md && echo t > ../../../temp/x")).toEqual({ code: 0, said: "export {};" });
    expect(read("Projects/quiz/private/tax/new.md")).toBe("one\n");
    expect(read("temp/x")).toBe("t\n");
  });

  it("runs the usual programs", () => {
    expect(run(folder(), "git --version >/dev/null && python3 -c 'open(\"p.md\",\"w\").write(\"p\")' && node -e 'require(\"fs\").writeFileSync(\"n.md\",\"n\")' && sort tax/letter.md | wc -l")).toMatchObject({ code: 0 });
    expect(read("Projects/quiz/private/p.md") + read("Projects/quiz/private/n.md")).toBe("pn");
  });

  it("writes nothing outside, not from a script nor from a program it leaves running", async () => {
    write("Projects/quiz/private/out.sh", `echo no > "${at("Projects/shop/readme.md")}"; echo no > ../src/index.ts; echo no > "${at("Projects/new.md")}"`);
    expect(run(folder(), "sh out.sh").code).not.toBe(0);
    run(folder(), "node -e 'require(\"child_process\").spawn(\"/bin/sh\",[\"out.sh\"],{detached:true,stdio:\"ignore\"}).unref()'");
    await new Promise((later) => setTimeout(later, 500));
    expect(read("Projects/shop/readme.md")).toBe("the shop");
    expect(read("Projects/quiz/src/index.ts")).toBe("export {};");
    expect(existsSync(at("Projects/new.md"))).toBe(false);
  });

  it("gets out by no link: one that is there, one it makes, one it moves, a second name of a file", () => {
    symlinkSync(at("Projects/shop"), at("Projects/quiz/private/shop"));
    const { said } = run(folder(), `echo no > shop/readme.md; echo no > shop/new.md; ln -s "${at("Projects/shop")}" mine; ln "${at("Projects/shop/readme.md")}" name; echo no > name; mv shop moved`);
    expect(said.match(/not permitted/gi)?.length).toBeGreaterThanOrEqual(5);
    expect(read("Projects/shop/readme.md")).toBe("the shop");
    expect(existsSync(at("Projects/shop/new.md"))).toBe(false);
    expect(existsSync(at("Projects/quiz/private/moved"))).toBe(false);
  });

  it("deletes and renames nothing in the project's own folder, and may in a copy of its own", () => {
    expect(run(folder(), "rm tax/letter.md").code).not.toBe(0);
    expect(run(folder(), "mv tax/letter.md tax/b.md").code).not.toBe(0);
    expect(run(folder(), "rm -rf ../private").code).not.toBe(0);
    expect(run(folder(), "echo new > n.md; mv n.md tax/letter.md").code).not.toBe(0);
    expect(read("Projects/quiz/private/tax/letter.md")).toBe("Dear Nora");
    write("copy/a.md", "a");
    expect(run(place("copy", "worktree"), "rm a.md; rm -rf ../copy; ls ..").said).toContain("copy");
    expect(existsSync(at("copy/a.md"))).toBe(false);
  });

  it("changes no settings, and nothing that is closed inside its place", () => {
    write("Projects/quiz/.claude/settings.json", "{}");
    closed = [at("Projects/quiz/private")];
    const { said } = run(place("Projects/quiz", "folder"), "echo x > .claude/settings.json; mkdir .husky; echo x > src/.env; echo x > private/tax/letter.md; echo fine > src/new.ts");
    expect(said.match(/not permitted/gi)).toHaveLength(4);
    expect(read("Projects/quiz/src/new.ts")).toBe("fine\n");
    expect(read("Projects/quiz/private/tax/letter.md")).toBe("Dear Nora");
  });

  it("reaches no network, not this Mac either", async () => {
    const address = await listen();
    // The server answers whoever is not locked, so a silence below is the lock's.
    const free = await fetch(address);
    expect([await free.text(), asked]).toEqual(["ok", 1]);
    const file = locked().shell(folder()) ?? "";
    const { execFile } = await import("node:child_process");
    const code = (command: string): Promise<number> => new Promise((done) => execFile("/usr/bin/sandbox-exec", ["-f", file, "/bin/sh", "-c", command], { cwd: folder().cwd }, (error) => done(error ? Number(error.code) || 1 : 0)));
    expect(await code(`/usr/bin/curl -sS -m 5 ${address}`)).not.toBe(0);
    expect(await code(`node -e 'fetch("${address}").then(()=>process.exit(0),()=>process.exit(7))'`)).toBe(7);
    expect(await code(`python3 -c 'import urllib.request as u; u.urlopen("${address}")'`)).not.toBe(0);
    expect(asked).toBe(1);
  });

  it("commits its files on its branch, and pushes, switches and sets nothing up", () => {
    repository("Projects/quiz");
    git("Projects/quiz", "worktree", "add", "-q", "-b", "crew/tax", at("copy"));
    mkdirSync(at("remote"));
    git("remote", "init", "-q", "--bare");
    git("Projects/quiz", "remote", "add", "origin", at("remote"));
    const copy = place("copy", "worktree");
    expect(run(copy, "echo b > b.md && git add b.md && git commit -q -m 'Add b' && rm b.md && echo c > c.md && git add -A && git commit -q -m 'Add c'").code).toBe(0);
    expect(git("copy", "log", "--format=%s")).toBe("Add c\nAdd b\nFirst");
    expect(git("copy", "status", "--porcelain")).toBe("");
    expect(git("Projects/quiz", "fsck", "--strict")).toBe("");
    const main = git("Projects/quiz", "rev-parse", "main");
    for (const command of ["git push -q origin crew/tax", "git config user.name X", "git branch other", "git update-ref refs/heads/main HEAD", "git checkout -q -b other", `echo x > "${at("Projects/quiz/.git/hooks/post-commit")}"`, `echo x > "${at("Projects/quiz/.git/packed-refs")}"`, "git remote add x y", "echo x > .git"])
      expect(run(copy, command).code, command).not.toBe(0);
    expect(git("Projects/quiz", "rev-parse", "main")).toBe(main);
    expect(git("Projects/quiz", "branch", "--format=%(refname:short)")).toBe("crew/tax\nmain");
    expect(git("remote", "for-each-ref")).toBe("");
    // No object that is there is written over.
    const object = git("Projects/quiz", "rev-parse", "main");
    const file = join(at("Projects/quiz/.git/objects"), object.slice(0, 2), object.slice(2));
    expect(run(copy, `chmod u+w "${file}"; echo x > "${file}"`).code).not.toBe(0);
    expect(run(copy, `rm -f "${file}"`).code).not.toBe(0);
  });

  it("commits in a repository of its folder's own", () => {
    repository("Projects/quiz/private");
    expect(run(folder(), "echo b > b.md && git add b.md && git commit -q -m 'Add b'").code).toBe(0);
    expect(git("Projects/quiz/private", "log", "-1", "--format=%s")).toBe("Add b");
  });

  it("that only answers writes in no project", () => {
    expect(run(place("Projects/quiz", "none"), "echo no > new.md").code).not.toBe(0);
    expect(run(place("Projects/quiz", "none"), "echo t > ../../temp/y").code).toBe(0);
  });

  it("can't write to its own lock", () => {
    const file = locked().shell(folder()) ?? "";
    expect(run(folder(), `echo > "${file}"`).code).not.toBe(0);
  });

  it("is held by the program that Claude Code runs each command through", () => {
    const through = (lock: string) => spawnSync(join(import.meta.dirname, "../../../engine/resources/axi-bin/pomade-crew-shell"), ["echo in > in.md; echo out > ../out.md"], { cwd: folder().cwd, encoding: "utf8", env: { ...process.env, INFINITARY_SHELL_LOCK: lock } });
    through(locked().shell(folder()) ?? "");
    expect([existsSync(at("Projects/quiz/private/in.md")), existsSync(at("Projects/quiz/out.md"))]).toEqual([true, false]);
    // A profile that is gone lets nothing run.
    rmSync(at("Projects/quiz/private/in.md"));
    through(at("state/gone.sb"));
    expect([existsSync(at("Projects/quiz/private/in.md")), existsSync(at("Projects/quiz/out.md"))]).toEqual([false, false]);
  });
});

describe.runIf(process.platform === "darwin")("a program's process", () => {
  it("speaks to its parent alone", async () => {
    const address = await listen();
    const { fork } = await import("node:child_process");
    write("script.cjs", `process.on("message", async () => {
      const fs = require("fs"); const cp = require("child_process"); const out = {};
      try { fs.writeFileSync(${JSON.stringify(at("temp/x"))}, "x"); out.write = true; } catch { out.write = false; }
      try { out.child = cp.spawnSync("/usr/bin/true").status === 0; } catch { out.child = false; }
      try { await fetch(${JSON.stringify(address)}); out.net = true; } catch { out.net = false; }
      process.send(out, () => process.exit(0));
    });`);
    const child = fork(at("script.cjs"), [], { execPath: "/usr/bin/sandbox-exec", execArgv: ["-f", locked().program() ?? "", process.execPath] });
    child.send("go");
    expect(await new Promise((told) => child.once("message", told))).toEqual({ write: false, child: false, net: false });
    expect(asked).toBe(0);
  });

  it("holds a script that left its realm, as the engine starts it", async () => {
    // A promise the host made leads to Node's own realm.
    const script = `const node = task("x").constructor.constructor("return process")();
      try { node.getBuiltinModule("fs").writeFileSync(${JSON.stringify(at("temp/out"))}, "x"); return "wrote"; } catch (error) { return error.code; }`;
    // By a path of its own, for the engine's types are not these files'.
    const core = join(import.meta.dirname, "../../../engine/src/core");
    type Child = { postMessage: (message: unknown) => void; onMessage: (hear: (message: unknown) => void) => void; onExit: (hear: (code: number | null) => void) => void };
    const { forkChildProcess } = (await import(join(core, "sql/forkChildProcess.ts"))) as { forkChildProcess: (entry: string) => { spawn: (lock?: string) => Child } };
    const ran = (lock: string | undefined) =>
      new Promise((done) => {
        const child = forkChildProcess(join(core, "program/programProcess.ts")).spawn(lock);
        child.onMessage((message) => {
          if ((message as { type: string }).type !== "call") done(JSON.stringify(message));
        });
        child.onExit((code) => done(`exit ${code}`));
        child.postMessage({ type: "run", script, args: null });
      });
    expect(await ran(locked().program())).toContain("EPERM");
    expect(existsSync(at("temp/out"))).toBe(false);
    // Without the lock it does get out, so it is the lock that holds it.
    expect(await ran(undefined)).toContain("wrote");
  });
});

describe("a file tool of a specialist", () => {
  it("writes where a command may", () => {
    symlinkSync(at("Projects/shop"), at("Projects/quiz/private/shop"));
    linkSync(at("Projects/shop/readme.md"), at("Projects/quiz/private/name"));
    closed = [at("Projects/quiz/src")];
    const lock = locked();
    const may = (where: EngineSpecialistPlace, path: string): boolean => lock.refusal(where, path) === undefined;
    const folder = place("Projects/quiz/private", "folder");
    expect(["tax/letter.md", "new/deep/a.md", at("Projects/quiz/private/b.md"), at("temp/x")].filter((path) => !may(folder, path))).toEqual([]);
    expect(["../src/index.ts", "shop/readme.md", "shop/new.md", "name", ".git/config", "a/.env", at("temp"), ".", "/etc/hosts", at("state/t1.sb")].filter((path) => may(folder, path))).toEqual([]);
    expect(may(place("Projects/quiz", "folder"), "src/a.ts")).toBe(false);
    expect(may(place("Projects/quiz", "none"), "a.md")).toBe(false);
  });

  it("has no place in the workspace's own folder, the agents' or the apps'", () => {
    const { closedTo } = locked();
    expect(closedTo(at("Projects/quiz"))).toBeUndefined();
    for (const way of ["", "Agents/Crew-specialists/x", "Apps", "Projects/quiz/.git"]) expect(closedTo(at(way)), way).toBeDefined();
  });
});

it("without macOS no command can be held", () => {
  expect(locked("linux").shell(place("Projects/quiz", "folder"))).toBeUndefined();
  expect(locked("linux").program()).toBeUndefined();
});
