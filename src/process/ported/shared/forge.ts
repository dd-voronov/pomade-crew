
export type ForgeKind = "github" | "gitlab" | "bitbucket" | "git" | "none";


const PUBLIC_HOSTS: Record<string, ForgeKind> = {
  "github.com": "github",
  "gitlab.com": "gitlab",
  "bitbucket.org": "bitbucket",
};


const PUBLIC_NAMES: Partial<Record<ForgeKind, string>> = {
  github: "GitHub",
  gitlab: "GitLab",
  bitbucket: "Bitbucket",
};

/**
 * The person's word for where a project lives (git integration PR 1.1): the
 * provider's own name on its public host ("GitHub"), which is the person's
 * word the way a model provider's is, else the host's address
 * ("git.example.com", and a host on the person's own server,
 * "github.example.com"). Null where there is no host to name - a project
 * kept only on this Mac, or a remote on this Mac's own disk.
 */
export function forgePlace(where: { kind: ForgeKind; host: string | null }): string | null {
  if (where.kind === "none" || !where.host) return null;
  return PUBLIC_HOSTS[where.host] === where.kind
    ? (PUBLIC_NAMES[where.kind] ?? where.host)
    : where.host;
}

