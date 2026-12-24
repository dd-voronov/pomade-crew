// An engine's sign-in to GitHub, which is the one `gh` has on this Mac, as for a crew in Pomade's terminals. The engine
// asks `gh` for it each time and keeps no token, so it is asked for once; a later change of `gh`'s is followed by itself.

const HOST = "github.com";

const WHY: Record<string, string> = {
  missing: "`gh` is not installed on this Mac",
  none: "`gh` is not signed in on this Mac; `gh auth login` does it",
  refused: "GitHub refused the sign-in `gh` has",
  unreachable: "GitHub could not be reached",
};

/** Why the engine has no sign-in to GitHub; undefined once it has one. */
export async function signInThroughGh(ask: <Answer>(request: string, ...args: unknown[]) => Promise<Answer>): Promise<string | undefined> {
  const { signIns } = await ask<{ signIns: { host: string }[] }>("inf:forges:list");
  if (signIns.some(({ host }) => host === HOST)) return undefined;
  const answer = await ask<{ ok: boolean; problem?: string }>("inf:forges:sign-in-cli", HOST);
  return answer.ok ? undefined : (WHY[answer.problem ?? ""] ?? "`gh` gave no sign-in");
}
