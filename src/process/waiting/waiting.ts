// The bodies of Infinitary's text that Crew holds ported but that no feature of Crew reads yet. Each
// names what it is and the feature it waits for; the files are the ported paths under `src/process/`
// and `resources/process/`. Typed by hand: it is Crew's own list, not a port.

export type WaitingText = {
  /** The name this body of text goes by. */
  readonly name: string;
  /** What it is, in one line. */
  readonly what: string;
  /** The feature it waits for. */
  readonly waitsFor: "live voice" | "the personal workspace";
  /** Its ported files, relative to the repository root. */
  readonly files: readonly string[];
};

const SKILLS = "resources/process/personal-workspace/skills";

export const WAITING_TEXTS: readonly WaitingText[] = [
  {
    name: "live voice call",
    what: "What the first mate's voice is told on a phone call with the captain, and the words it hears back from its tools and the card in front.",
    waitsFor: "live voice",
    files: ["src/process/ported/core/prompts/liveVoiceCall.ts"],
  },
  {
    name: "voice moves",
    what: "The moves and acts the voice may press on the card stack, and the refusals it hears when one does not happen.",
    waitsFor: "live voice",
    files: ["src/process/ported/shared/voiceMoves.ts"],
  },
  {
    name: "skill: personal-panel",
    what: "How a personal panel is built, looks and reads, and the checks to run before reporting; the one copy every other panel skill reads with.",
    waitsFor: "the personal workspace",
    files: [`${SKILLS}/personal-panel/SKILL.md`],
  },
  {
    name: "lesson panel template",
    what: "The tested subject-panel template, files an agent copies into the workspace after a finished lessons round.",
    waitsFor: "the personal workspace",
    files: [
      `${SKILLS}/personal-panel/parts/lesson/manifest.json`,
      `${SKILLS}/personal-panel/parts/lesson/panel.css`,
      `${SKILLS}/personal-panel/parts/lesson/panel.tsx`,
      `${SKILLS}/personal-panel/parts/lesson/record.ts`,
      `${SKILLS}/personal-panel/parts/lesson/server.ts`,
    ],
  },
  {
    name: "skill: clock-timer-scratchpad",
    what: "Three small panels that carry no app data (a clock, a countdown timer, a scratchpad) and what they teach about local state and calm motion.",
    waitsFor: "the personal workspace",
    files: [`${SKILLS}/clock-timer-scratchpad/SKILL.md`],
  },
  {
    name: "skill: github-prs",
    what: "The captain's open pull and merge requests in a panel: the forge changes read, the checks as one status dot, and the empty and signed-out states.",
    waitsFor: "the personal workspace",
    files: [`${SKILLS}/github-prs/SKILL.md`],
  },
  {
    name: "skill: quota",
    what: "Subscription quota in a panel, with the honesty rules a number must keep (unknown is never zero, stale says its age).",
    waitsFor: "the personal workspace",
    files: [`${SKILLS}/quota/SKILL.md`],
  },
  {
    name: "skill: runbooks",
    what: "How to create or customize lasting guidance, or a skill, for the first mate or every crewmate as a personal runbook.",
    waitsFor: "the personal workspace",
    files: [`${SKILLS}/runbooks/SKILL.md`],
  },
  {
    name: "skill: tasks-and-feed",
    what: "Work and activity in a panel: row tones, the feed line, what the app's own panels already do, and the state of the app-data path.",
    waitsFor: "the personal workspace",
    files: [`${SKILLS}/tasks-and-feed/SKILL.md`],
  },
  {
    name: "skill: usage",
    what: "The crew's tokens in a live panel, the honesty rules a number must keep, and the general guide to the `sql` read and its views.",
    waitsFor: "the personal workspace",
    files: [`${SKILLS}/usage/SKILL.md`],
  },
];
