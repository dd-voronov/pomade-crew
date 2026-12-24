import type { AccountLimit, HostAccount } from "@core/accounts/hostAccount";
import type { CoreServices } from "@core/coreServices";
import type { EngineAccount, EngineLimit } from "../../../src/engine/contract";
import { ACCOUNT } from "./firstStart";

/** A core's word on the account, as Crew passes it on. */
export function limitOf(limit: AccountLimit): EngineLimit | undefined {
  if ("cutOff" in limit) {
    const { class: kind, model, limit: named, resetsAt } = limit.cutOff;
    return {
      kind: "cut-off",
      about: model ?? named ?? kind,
      refused: true,
      ...(resetsAt === undefined ? {} : { resetsAt }),
      whole: limit,
    };
  }
  const { windowId, status, resetsAt, utilization } = limit.reading;
  if (windowId === undefined) return undefined;
  return {
    kind: "reading",
    about: windowId,
    refused: status === "rejected",
    ...(resetsAt === undefined ? {} : { resetsAt }),
    ...(utilization === undefined ? {} : { used: utilization }),
    whole: limit,
  };
}

/** The account's limits between this core and Crew, which has them from every group's. */
export function crewLimits(account: EngineAccount | undefined): {
  host: HostAccount;
  /** Tells this core alone. */
  hear: (limit: AccountLimit) => void;
  take: (limit: EngineLimit) => void;
} {
  let hear: (limit: AccountLimit) => void = () => {};
  return {
    host: {
      heard: (limit) => {
        const told = limitOf(limit);
        if (told) account?.heard(told);
      },
      attach: (given) => {
        hear = given;
      },
    },
    hear: (limit) => hear(limit),
    take: ({ whole }) => hear(whole as AccountLimit),
  };
}

/** Another login is in the crew's folder, or none: this core starts from it anew. */
export async function loginReplaced({
  vault,
  servedModels,
  firstRun,
  firstmate,
}: Pick<CoreServices, "vault" | "servedModels" | "firstRun"> & {
  firstmate: Pick<CoreServices["firstmate"], "holdSeatFor">;
}): Promise<void> {
  await vault.loginReplaced(ACCOUNT);
  void servedModels.refresh(ACCOUNT);
  void firstRun.reconcile();
  // The first mate's session holds the old login until its turn ends; the next one opens on the new.
  void firstmate.holdSeatFor(ACCOUNT).then((release) => release());
}
