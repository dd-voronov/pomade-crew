import { OwnCore } from "../ownCore";
import type { CatalogAccount, CatalogReader, CatalogReadResult } from "./servedModels";

type Kept = { reading?: Promise<CatalogReadResult>; landed?: CatalogReadResult };

/** By the account's folder, for all cores of the process. */
const lists = new Map<string, Kept>();

/**
 * A read of an account's list steps aside while its folder is in use. Cores
 * beside each other work on one account, so the one that started first would
 * keep the others on the shipped catalog: a read that stepped aside takes the
 * list another core is reading, or read last.
 */
export function sharedAmongCores(
  folderOf: (account: CatalogAccount) => string,
  reader: CatalogReader,
): CatalogReader {
  return async (account) => {
    if (!OwnCore.isRunning()) return reader(account);
    const folder = folderOf(account);
    const kept = lists.get(folder) ?? {};
    lists.set(folder, kept);
    const theirs = kept.reading;
    const mine = reader(account);
    if (!theirs) kept.reading = mine;
    try {
      const result = await mine;
      if (result.status === "ok") kept.landed = result;
      if (result.status !== "deferred") return result;
      const other = await theirs?.catch(() => undefined);
      return other?.status === "ok" ? other : (kept.landed ?? result);
    } finally {
      if (kept.reading === mine) delete kept.reading;
    }
  };
}
