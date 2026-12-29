import { Type } from "typebox";
import { boundTool } from "../session/tools";
import type { TaskService } from "../tasks/taskService";
import { takenBackRefusalText } from "./takeBack";

/**
 * Messages of the captain's that reach this first mate through the host
 * (`HostCapabilities.passedRequests`): the captain wrote them once for all
 * their crews, and the host chose this one. Each is the captain's own message
 * here, under the id the host gave it. One that belongs to another crew goes
 * back to the host with `send_back_request`, and nothing more is done for it.
 */
export type HostPassedRequests = {
  /** Whether one may come or go back now; absent, always. While it says no, the first mate has no tool for it. */
  isServed?(): boolean;
  /**
   * `back`: this first mate sent it back. `called-back`: the captain took it from this crew, and the host closes
   * the work it began. Undefined: the captain wrote it here.
   */
  state(askId: string): "open" | "back" | "called-back" | undefined;
  /** Kept by the host once it returns; a throw keeps nothing. */
  sendBack(askId: string, reason: string): void;
};

/** Whether the first mate is given the tool that sends one back. */
export const takesPassed = (passed: HostPassedRequests | undefined): boolean =>
  passed !== undefined && (passed.isServed?.() ?? true);

export const SEND_BACK_TOOL = "send_back_request";
const REASON_MAX = 300;

/** The first of these messages that was sent back. */
export function sentBackOf(
  passed: HostPassedRequests | undefined,
  askIds: Iterable<string>,
): string | undefined {
  if (!passed) return undefined;
  for (const id of askIds) if (passed.state(id) === "back") return id;
  return undefined;
}

/** The tool text a call meets when it would be credited to a message that was sent back. */
export function sentBackRefusalText(askId: string): string {
  // i18n-exempt: served to the first mate as a refusal, never shown to a person
  return `You sent message ${askId} back, so this call is refused and nothing happened: another group does it. Work for another message names that message's ask_id; unrelated work sets ask_id to "".`;
}

/** The work under way or done for a message, by key; what was dropped, and what the message is only tied to, is none. */
function workFor(tasks: TaskService, askId: string): string[] {
  const { work, tied } = tasks.capture.askCoverage([askId]);
  return work
    .filter(({ id, status }) => !tied.has(id) && status !== "dropped")
    .filter(({ id }) => tasks.get(id)?.kind === "work")
    .map(({ id, key }) => key || id);
}

export type SendBackHost = {
  passed: HostPassedRequests;
  tasks: TaskService;
  /** Why the first mate may not name this message now. */
  nameRefusal(askId: string): string | undefined;
  /** The host has it: the message ends here, with this as its answer. */
  sentBack(askId: string): void;
};

// i18n-exempt: served to the first mate, never shown to a person
export function createSendBackTool({ passed, tasks, nameRefusal, sentBack }: SendBackHost) {
  return boundTool({
    name: SEND_BACK_TOOL,
    label: "Send a request back",
    description:
      "Send back a message listed in passed_on that belongs to another group. The app takes it to the right group, so do nothing else for it: no task, no card, no request to the captain to ask elsewhere. Not for a message the captain wrote to you directly, nor for one you started work for.",
    parameters: Type.Object({
      ask_id: Type.String({ description: "The message's id, as passed_on lists it." }),
      reason: Type.String({
        description:
          "Why it is not your group's, and which group it looks like when you can tell. One plain sentence in the language of the message; the captain reads it.",
      }),
    }),
    run: ({ ask_id: askId, reason: given }) => {
      const reason = given.trim();
      const ask = tasks.capture.getAsk(askId);
      const state = passed.state(askId);
      if (ask?.takenBackAt !== undefined || state === "called-back")
        return { text: takenBackRefusalText(askId) };
      if (state === "back")
        return { text: `Message ${askId} is sent back already. Do nothing more for it.` };
      const unnamed = nameRefusal(askId);
      if (unnamed) return { text: `Not sent back: ${unnamed}` };
      if (state === undefined)
        return {
          text: "Not sent back: the captain wrote this message to you directly. Tell them which group it belongs to.",
        };
      const work = workFor(tasks, askId);
      if (work.length > 0)
        return {
          text: `Not sent back: ${work.join(", ")} is work for this message, so the message stays with your group. If that work was a mistake, drop it first, then send the message back.`,
        };
      if (reason === "" || reason.length > REASON_MAX)
        return {
          text: `Not sent back: give the reason in one sentence of at most ${REASON_MAX} characters.`,
        };
      passed.sendBack(askId, reason);
      sentBack(askId);
      return {
        text: `Message ${askId} is sent back, and the app takes it to another group. Do nothing more for it and don't tell the captain about it: they see your reason.`,
      };
    },
  });
}
