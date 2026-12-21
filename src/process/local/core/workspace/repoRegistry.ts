// Crew's stand-in for upstream `src/core/workspace/repoRegistry.ts`, the app's list of registered
// repositories. The ported messages look a repository up to name its host, and list them with
// their projects to name the ones a refusal passes.

import type { ForgeKind } from "../../../ported/shared/forge.ts";
import type { RepoView } from "../../shared/repos.ts";

export type RepoRegistry = {
  get(id: string): { host?: { kind: ForgeKind; name: string } } | undefined;
  list(): RepoView[];
  projectOf(repoId: string): { key: string; name: string } | undefined;
};
