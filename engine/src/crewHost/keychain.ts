import { execFile } from "node:child_process";
import { homedir, userInfo } from "node:os";
import { absentKeychain, type HostKeychain } from "@core/host";

const SECURITY = "/usr/bin/security";
/** The tool's exit code for an item that is not there. */
const NOT_FOUND = 44;

export type RunSecurity = (args: string[]) => Promise<{ code: number; stdout: string }>;

const runSecurity: RunSecurity = (args) =>
  new Promise((resolve) => {
    execFile(SECURITY, args, { timeout: 5000 }, (error, stdout) => {
      const code = error === null ? 0 : typeof error.code === "number" ? error.code : -1;
      resolve({ code, stdout });
    });
  });

/** An attribute as the tool prints it: `"acct"<blob>="nora"`, or a time with its hexadecimal form before it. */
const attribute = (text: string, name: string): string | undefined =>
  new RegExp(`"${name}"<[a-z]+>=(?:0x[0-9A-F]+\\s+)?"([^"]*)"`).exec(text)?.[1];

/**
 * Whether Claude Code keeps a login for a folder in this Mac's Keychain, and
 * since when. The login itself is never read: the core takes it as one that
 * is there and cannot be read, which serves, and Claude Code alone uses it.
 * An attribute read asks the person nothing.
 */
export function attributesOnlyKeychain(run: RunSecurity = runSecurity): HostKeychain {
  return {
    findGenericPassword: async ({ service, account }) => {
      const named = account === undefined ? [] : ["-a", account];
      const { code, stdout } = await run(["find-generic-password", "-s", service, ...named]);
      if (code === NOT_FOUND) return { kind: "absent" };
      if (code !== 0) return { kind: "failed", code, message: "the Keychain gave no answer" };
      const modifiedAt = attribute(stdout, "mdat")?.replace("\\000", "");
      const found = attribute(stdout, "acct");
      return {
        kind: "found",
        ...(modifiedAt ? { modifiedAt } : {}),
        ...(found ? { account: found } : {}),
      };
    },
    readGenericPassword: async () => ({
      kind: "failed",
      message: "Crew never reads a login",
    }),
  };
}

/** A process with another home, such as a test's, has no business with the Keychain of the one it runs under. */
export const crewKeychain = (): HostKeychain =>
  process.platform === "darwin" && homedir() === userInfo().homedir
    ? attributesOnlyKeychain()
    : absentKeychain;
