import { HERE } from "@shared/deviceNames";
import { appTool } from "../axi/appToolWords";
import { type RenewalParts, type SessionRenewal } from "../../../local/core/session/session.ts";
import { approvalOwner, type MergeIssuer, mergeApprover } from "./mergeIssuerWords";
import { type RestartStanding, restartStandingWords } from "./restartStanding";


/**
 * Why a task's conversation is a new one: its session renewed, the recorded
 * one could not be reopened, or the task moved to a provider whose client
 * cannot reopen it (INF-849), named in `to`.
 */
export type CrewmateRestart =
  | SessionRenewal
  | { from: string; changed: "unopenable" }
  /** The earlier one reached its model's context limit and could not go on (`CrewRenewals.recoverContext`). */
  | { from: string; changed: "context" }
  /** The provider kept refusing its requests the same way, and the first mate restarted it (`CrewRenewals.unstick`). */
  | { from: string; changed: "refused" }
  /**
   * The app, or the computer that runs work it ran on, stopped unexpectedly
   * twice in a row under its turn, and the first mate restarted it (`CrewRenewals.unstick`).
   */
  | { from: string; changed: "crashed" }
  /**
   * A repair of the approved change opened on the same task after its builder
   * rested while its approval waited (INF-10951 part 2; `repairLane.ts`): at
   * Normal, or the builder's own level for a send-back or a held batch of one.
   * `head` is the version the captain approved, when one approval stands;
   * `at` tells one repair from another on the same conversation.
   */
  | {
      from: string;
      changed: "repair";
      issuer?: MergeIssuer;
      exactOffer?: true;
      level: "normal" | "builder";
      head?: string;
      at: number;
    }
  | { from: string; changed: "moved"; to: string }
  /**
   * The task moved to another computer (docs/helper.md, "Moving a started
   * task"); `leftBehind` when it moved off one out of reach, from the
   * commit the home held (docs/helper.md, "Moving a task off a computer
   * that is out of reach").
   */
  | {
      from: string;
      changed: "computer";
      to: string;
      leftBehind?: { on: string; head: string };
      /** The first mate arrived on the computer whose work service ran it, and took the work over (docs/devices.md, "The work already there"). */
      joined?: true;
    };


/**
 * Why the prompt a conversation started under no longer stands, as its
 * crewmate is told, from the typed parts its record compared
 * (`RenewalParts`): an update only when the builds differ, and "without an app
 * update" only when both are known to be the same; otherwise the tools or
 * words that moved, with no cause claimed.
 */
function promptChangeWords(parts: RenewalParts | undefined): string {
  const same = parts?.update === false;
  // i18n-exempt: served to the crewmate, never shown to a person
  const still = same ? " without an app update" : "";
  // i18n-exempt: served to the crewmate, never shown to a person
  const setting = same
    ? ", with a setting or a fact of the task such as its delivery or rigor"
    : "";
  // i18n-exempt: served to the crewmate, never shown to a person
  const words = {
    update:
      "the app was updated, and the instructions and tools you started this task under changed",
    both: `the tools and instructions you started this task under changed${still}`,
    tools: `the tools you started this task under changed${still}: a tool came, went or is described differently`,
    instructions: `the instructions you started this task under changed${still}${setting}`,
    unknown: "the instructions and tools you started this task under changed",
  };
  if (parts?.update) return words.update;
  if (parts?.tools) return parts.words ? words.both : words.tools;
  return parts?.words ? words.instructions : words.unknown;
}

/**
 * What a crewmate is told on the first prompt of a conversation that
 * replaced its task's earlier one: why, that it continues rather than
 * starts, where its record and its earlier conversation are, and the brief
 * it first received. The message that brought it back follows.
 */
export function crewmateRestartText(input: {
  restart: CrewmateRestart;
  /** The task's key, which `tasks` reads its record by. */
  taskKey: string;
  /** The brief its first turn served, when the record holds it. */
  brief?: string;
  /** `brief` is a review's served brief after its review section, which the current assignment carries. */
  reviewRest?: true;
  /** Where the transcript of its earlier conversation is saved, on the computer it runs on. */
  earlier?: string;
  /** The task's list and policies as the turn serving this is composed; none for a review. */
  now?: RestartStanding;
}): string {
  const { restart } = input;
  const standing = input.now ? restartStandingWords(input.now, input.brief) : "";
  const kept =
    "A reopened conversation would have kept the old ones, so you continue in a new conversation on the current ones.";
  const why =
    restart.changed === "unopenable"
      ? "your earlier conversation could not be reopened, so you continue in a new one."
      : restart.changed === "context"
        ? "your earlier conversation reached the model's context limit, so you continue in a new one."
        : restart.changed === "refused"
          ? "the provider refused your earlier conversation's requests the same way several times in a row, so the first mate restarted you in a new one."
          : restart.changed === "repair"
            ? // i18n-exempt: served to the crewmate, never shown to a person
              `${mergeApprover(restart.issuer)} approved your change, and while it waited to merge your earlier conversation ended. Something now needs the approved change repaired, so you continue in a new conversation that repairs it.`
            : restart.changed === "crashed"
              ? // i18n-exempt: served to the crewmate, never shown to a person
                "the app stopped unexpectedly twice in a row while your earlier conversation's turn ran, so the first mate restarted you in a new one. That turn may have started what brought it down, such as a build or test that used up the computer's memory: check what it ran before you run it again."
              : restart.changed === "moved"
                ? `your task moved to ${restart.to}, which cannot reopen a conversation another provider held, so you continue in a new one.`
                : restart.changed === "computer" && restart.leftBehind
                  ? `your task moved to ${restart.to} while ${restart.leftBehind.on}, where it ran, was out of reach, so nothing came from ${restart.leftBehind.on}. Your working copy starts at commit ${restart.leftBehind.head.slice(0, 7)}, the newest of your commits that the computer the first mate lives on held, and your task folders hold only what that computer had of them. What only ${restart.leftBehind.on} held stays there: commits after that one, edits you had not committed, files git did not track, and the evidence and card bodies you wrote there. Check your working copy against your record before you act, and redo what it lacks. When ${restart.leftBehind.on} is back, the app keeps that copy and tells you where it is. Paths in your earlier messages and your brief name the folders on ${restart.leftBehind.on}, so use the ones your instructions name now.`
                  : restart.changed === "computer" && restart.joined
                    ? // i18n-exempt: served to the crewmate, never shown to a person
                      `your first mate moved to ${restart.to}, the computer your task already ran on, and took over the work that computer ran for it. Your working copy stays at the same path, and your evidence, your card bodies and your handed files were moved into the folders your instructions name now. Paths in your earlier messages and your brief that name your task's folders name the old ones, so use the ones your instructions name now.`
                    : restart.changed === "computer"
                      ? `your task moved to ${restart.to}, where your working copy, your evidence, your card bodies and your handed files were moved with it, in the folders your instructions name now. Paths in your earlier messages and your brief name the folders on the computer it left, so use the ones your instructions name now.`
                      : restart.changed.includes("prompt")
                        ? // i18n-exempt: served to the crewmate, never shown to a person
                          `${promptChangeWords(restart.parts)}. ${kept}`
                        : `${HERE.this}'s own instructions and skills changed since your earlier conversation began. ${kept}`;
  return [
    `Your conversation has restarted: ${why} Your earlier conversation is not in this one.`,
    `You are continuing your task, not starting it. What you committed and changed is in your working copy, and your reports, your last card and your brief are on your task's record: read it with ${appTool("tasks")} (key ${input.taskKey}) before you act, and do not redo work it shows done.${input.earlier ? ` If you need more, the transcript of your earlier conversation is saved at ${input.earlier}; read only the parts you need.` : ""}`,
    ...(restart.changed === "repair"
      ? [repairRules(restart.head, restart.issuer, restart.exactOffer)]
      : []),
    ...(input.brief
      ? [
          input.reviewRest
            ? `The rest of your task's brief, as you first received it; its review section follows, at the current version, as the current review assignment:\n\n${input.brief}`
            : `Your task's brief, as you first received it:\n\n${input.brief}`,
        ]
      : []),
    ...(standing ? [standing] : []),
    "The message that brought you back follows.",
  ].join("\n\n");
}

/**
 * What a repair conversation's first turn holds beside its brief (INF-10951
 * part 2): the version the captain approved, where the change's saved story
 * is, and the rules that keep or end that approval.
 */
function repairRules(
  head: string | undefined,
  issuer: MergeIssuer | undefined,
  exactOffer?: true,
): string {
  // i18n-exempt: served to the crewmate, never shown to a person
  return [
    `${approvalOwner(issuer, true)} merge approval ${head ? `covers version ${head}` : "covers the version your task's record names"}, and the change's story is saved on your task's record as it was approved: keep its title and What changed unless the repair changes the work.`,
    issuer === "direction" || exactOffer
      ? "Repair only what the message asks. A new commit needs a new merge decision. Bring checks to green and offer the new version for a fresh decision."
      : `Repair only what the message below asks: bring the branch up to date, fix what failed, or answer what the host reports. Never redo the approved work. When you push a new version, declare it with ${appTool("check_change")} conflictRepair from the approved version (or the last accepted repair): impact none keeps ${approvalOwner(issuer)} approval, and the app merges once checks pass, with no new merge card; changed-work ends the approval and you put up a new merge card under the task's current policy; unknown holds the merge until an independent crewmate assesses it. Compare behavior, never only the files or the line count.`,
    "Once the version waits to merge again, this conversation ends; the captain's words bring back the conversation that built the change.",
  ].join("\n\n");
}

