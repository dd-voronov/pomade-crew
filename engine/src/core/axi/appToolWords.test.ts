import { describe, expect, it } from "vitest";
import { APP_TOOL_COMMANDS } from "./appToolRegistry";
import {
  appTool,
  appToolWordsMode,
  BRIDGED_APP_TOOL_NAMES,
  DISTINCTIVE_BRIDGED_APP_TOOLS,
  inSeatCommands,
  keepAppToolMentions,
  renderAppToolMentions,
  renderKeptAppToolMentions,
  withAppToolWords,
} from "./appToolWords";

/**
 * INF-9584 part 3 (`served-words`): every served mention of the 25 bridged
 * crewmate app tools goes through one helper, naming tools until a runtime's
 * switch is on and `<command> <verb>` once it is on.
 */
describe("appToolWords (INF-9584 part 3)", () => {
  it("defaults to tools mode and maps every bridged tool to itself", () => {
    expect(appToolWordsMode()).toBe("tools");
    expect(BRIDGED_APP_TOOL_NAMES).toHaveLength(25);
    expect(DISTINCTIVE_BRIDGED_APP_TOOLS).toHaveLength(20);
    for (const tool of BRIDGED_APP_TOOL_NAMES) {
      expect(appTool(tool)).toBe(tool);
      expect(appTool(tool, "tools")).toBe(tool);
    }
  });

  it("maps every bridged tool to its registry command and verb in commands mode", () => {
    const expected = new Map<string, string>();
    for (const entry of APP_TOOL_COMMANDS) {
      for (const { verb, tool } of entry.verbs) {
        expected.set(tool, `${entry.command} ${verb}`);
      }
    }

    withAppToolWords("commands", () => {
      expect(appToolWordsMode()).toBe("commands");
      for (const tool of BRIDGED_APP_TOOL_NAMES) {
        expect(appTool(tool)).toBe(expected.get(tool));
      }
      expect(appTool("emit_card", "tools")).toBe("emit_card");
    });

    expect(appToolWordsMode()).toBe("tools");
  });

  it("propagates mode across async boundaries and restores nested modes", async () => {
    const seen = await withAppToolWords("commands", async () => {
      await Promise.resolve();
      const outer = appTool("check_change");
      const inner = await withAppToolWords("tools", async () => {
        await Promise.resolve();
        return appTool("check_change");
      });
      const afterInner = appTool("check_change");
      return { outer, inner, afterInner };
    });

    expect(seen).toEqual({
      outer: "pomade-crew-change check",
      inner: "check_change",
      afterInner: "pomade-crew-change check",
    });
    expect(appTool("check_change")).toBe("check_change");
  });

  it("expands {{tool:...}} placeholders in both modes and refuses unknown names", () => {
    const sample = "Call {{tool:prepare_change}}, then {{tool:open_change}} and {{tool:report}}.";
    expect(renderAppToolMentions(sample)).toBe("Call prepare_change, then open_change and report.");
    expect(renderAppToolMentions(sample, "commands")).toBe(
      "Call pomade-crew-change prepare, then pomade-crew-change open and pomade-crew-task report.",
    );
    expect(withAppToolWords("commands", () => renderAppToolMentions(sample))).toBe(
      "Call pomade-crew-change prepare, then pomade-crew-change open and pomade-crew-task report.",
    );
    expect(renderAppToolMentions("Plain text without placeholders")).toBe(
      "Plain text without placeholders",
    );
    expect(() => renderAppToolMentions("Bad {{tool:not_a_real_tool}}")).toThrow(
      /Unknown bridged app tool placeholder: not_a_real_tool/,
    );
  });
});

// The captain's answer on INF-9705's review (fix-here): a brief one task
// files for another is kept whole and read in its reader's words.
describe("a kept brief", () => {
  it("keeps every mention a placeholder until its reader renders it", () => {
    const kept = keepAppToolMentions(
      () =>
        `Show it with ${appTool("emit_card")}; ${renderAppToolMentions("then {{tool:report}}")}.`,
    );
    expect(kept).toBe("Show it with {{tool:emit_card}}; then {{tool:report}}.");
    expect(renderKeptAppToolMentions(kept, "tools")).toBe("Show it with emit_card; then report.");
    expect(withAppToolWords("commands", () => renderKeptAppToolMentions(kept))).toBe(
      "Show it with pomade-crew-card emit; then pomade-crew-task report.",
    );
  });

  it("leaves a placeholder the captain's own words hold that names no tool", () => {
    expect(renderKeptAppToolMentions("They typed {{tool:x}}.", "commands")).toBe(
      "They typed {{tool:x}}.",
    );
  });
});

// Intent: INF-10069's approved plan, part `firstmate-commands`: "Served words name commands".
describe("fixed text in the first mate's commands", () => {
  it("names a tool by its command where the wording can only mean the tool, once", () => {
    const REWORDED = {
      "Use crew_status, or the tasks query, which reads the backlog.":
        "Use pomade-crew status, or pomade-crew-task tasks, which reads the backlog.",
      "Read saved plans with tasks by key.":
        "Read saved plans with pomade-crew-task tasks by key.",
      "Search it with the knowledge tool.": "Search it with pomade-crew-knowledge search.",
      "The integrations tool lists each one's events.":
        "pomade-crew-app integrations lists each one's events.",
      "Linear is already connected; integrations lists it.":
        "Linear is already connected; pomade-crew-app integrations lists it.",
      "on_event (integration/event; event_filter from integrations).":
        "on_event (integration/event; event_filter from pomade-crew-app integrations).",
      "Read its key from the task board or tasks.":
        "Read its key from the task board or pomade-crew-task tasks.",
      "Read the result through tasks/crew_status.":
        "Read the result through pomade-crew-task tasks/pomade-crew status.",
      "Use personalize to remove a panel.": "Use pomade-crew-app personalize to remove a panel.",
      "Keys come from app_state read models.offered, provider-qualified.":
        "Keys come from pomade-crew-app state --read models.offered, provider-qualified.",
      'Read it with app_state read firstmate.guide, args {"name": "<guide>"}, and follow it.': `Read it with pomade-crew-app state --read firstmate.guide --args '{"name": "<guide>"}', and follow it.`,
    };
    for (const [tools, commands] of Object.entries(REWORDED)) {
      expect(inSeatCommands(tools)).toBe(commands);
      expect(inSeatCommands(commands)).toBe(commands);
    }
  });

  it("leaves the same words alone where they are prose", () => {
    const prose =
      "Name the tasks by their keys, move tasks with no project, search their saved knowledge, and open Settings, such as integrations and inbox.";
    expect(inSeatCommands(prose)).toBe(prose);
  });
});
