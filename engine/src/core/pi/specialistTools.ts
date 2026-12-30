import { Type } from "typebox";
import { LEAD_TOOLS } from "../axi/leadTools";
import { SPECIALIST_TOOLS } from "../axi/specialistTools";
import { DOCUMENTS_DESCRIPTION, documentsUnsaid } from "../orchestrator/briefDocuments";
import type { StartSpecialistInput } from "../orchestrator/specialistStart";
import { type BoundTool, boundTool, callWithSignal, crewmateTool, stringEnum } from "../session/tools";

/**
 * How a specialist is started, by the first mate and by a team lead, and the
 * tools only a specialist has. Nobody is served the first while the host
 * lists none (`orchestrator/specialists.ts`).
 */

const START = { name: SPECIALIST_TOOLS.start, label: "Start specialist" } as const;
const WHAT =
  "Start one of the captain's specialists on a task: a crewmate with instructions, skills and tools of its own, for work in its field that is no code. The list says who there is and what each is for. It knows only what you write here and the documents you name.";

/** `taken`: when the files of a working copy go in, and where. */
const askedFor = (taken: string) => ({
  specialist: Type.String({ description: "Its name, as the list has it." }),
  title: Type.String({ description: "Sentence-case title saying what it does (max 64 chars)." }),
  goal: Type.String({ description: "What done looks like, and all it must know." }),
  where: Type.Optional(
    stringEnum(["worktree", "folder", "none"], {
      description:
        `Where it writes: worktree, a working copy whose files go into ${taken}; folder, the project's folder itself, one task at a time; none, it only answers. Left out, its own choice, else worktree in a project with git and folder in one without.`,
    }),
  ),
  documents: Type.Optional(Type.Array(Type.String(), { description: DOCUMENTS_DESCRIPTION })),
});

type Asked = {
  specialist: string;
  title: string;
  goal: string;
  where?: "worktree" | "folder" | "none";
  documents?: string[];
};

const asked = (params: Asked): StartSpecialistInput => ({
  specialist: params.specialist,
  title: params.title,
  goal: params.goal,
  ...(params.where ? { where: params.where } : {}),
  ...(params.documents ? { documents: params.documents } : {}),
});

const NOTHING = "Nothing was started.";

export type FirstmateStartSpecialist = StartSpecialistInput & {
  repoId?: string;
  after?: string[];
  parent?: string;
};

/** The first mate's. `start` answers with what was filed, or why nothing was. */
export function createStartSpecialistTool(
  start: (input: FirstmateStartSpecialist) => Promise<string>,
): BoundTool {
  return boundTool({
    ...START,
    description: `${WHAT} Its task closes when the captain accepts the result on its card, never by its report.`,
    parameters: Type.Object({
      ...askedFor("the project when the captain accepts"),
      user_words: Type.Optional(
        Type.String({ description: "The captain's verbatim words for this task; else omit." }),
      ),
      repo_id: Type.Optional(
        Type.String({ description: "The project it is for, by its id; left out, it belongs to none and only answers." }),
      ),
      blocked_by: Type.Optional(
        Type.Array(Type.String(), { description: "Tasks that must close first, by key." }),
      ),
      parent: Type.Optional(Type.String({ description: "The task it is a part of, by key." })),
    }),
    run: async (params) => {
      const unsaid = documentsUnsaid(params.documents);
      if (unsaid) return { text: `${NOTHING} ${unsaid}` };
      return {
        text: await start({
          ...asked(params),
          ...(params.user_words !== undefined ? { userWords: params.user_words } : {}),
          ...(params.repo_id ? { repoId: params.repo_id } : {}),
          ...(params.blocked_by?.length ? { after: params.blocked_by } : {}),
          ...(params.parent ? { parent: params.parent } : {}),
        }),
      };
    },
  });
}

/** A team lead's: in the lead's own project, of its crew. */
export const START_SPECIALIST_TOOL = crewmateTool({
  ...START,
  description: `${WHAT} You take its result as you take any of your crew's: ${LEAD_TOOLS.answerCard} answers its card, ${LEAD_TOOLS.merge} takes the files of a working copy, and ${LEAD_TOOLS.close} closes a task that is still open. What it wants to send, delete or change outside its place the captain alone allows.`,
  parameters: Type.Object({
    ...askedFor("your branch when you merge them"),
    after: Type.Optional(
      Type.Array(Type.String(), { description: "Tasks of your crew that must close first, by key." }),
    ),
  }),
  bind: ({ onStartSpecialist }) =>
    onStartSpecialist &&
    (async (params, signal) => {
      const unsaid = documentsUnsaid(params.documents);
      if (unsaid) return { text: `${NOTHING} ${unsaid}` };
      return {
        text: await callWithSignal(
          onStartSpecialist,
          [{ ...asked(params), ...(params.after?.length ? { after: params.after } : {}) }],
          signal,
        ),
      };
    }),
});

export const SHOW_RESULT_TOOL = crewmateTool({
  name: SPECIALIST_TOOLS.result,
  label: "Show result",
  description:
    "Show your finished result on the one card of it, to the captain, or to your team lead when you have one: they accept it, or say what to change. Call it again after a change and the same card is redrawn. Commit your files first when you work in a working copy of your own. Any question on the way goes on a card of its own with emit_card.",
  parameters: Type.Object({
    title: Type.String({ description: "The result in one line, sentence case." }),
    body: Type.String({
      description: "The card, as HTML as in emit_card: the answer first, then what it rests on, what is not certain, and each document by its path.",
    }),
    note: Type.Optional(
      Type.String({
        description:
          "What you learned that a later task of yours needs, in a few plain sentences. The card shows it, and it goes into your notes only on the captain's yes: as they accept your result, or, when you have a team lead, as they say that the whole task is tested.",
      }),
    ),
  }),
  bind: ({ specialist }) =>
    specialist &&
    (async (params, signal) => ({
      text: await callWithSignal(
        specialist.showResult,
        [{ title: params.title, body: params.body, ...(params.note?.trim() ? { note: params.note.trim() } : {}) }],
        signal,
      ),
    })),
});

/** Past this the captain could not read on the card what they allow. */
const OUTSIDE_MAX = 4_000;

export const RUN_OUTSIDE_TOOL = crewmateTool({
  name: SPECIALIST_TOOLS.outside,
  label: "Run outside",
  description:
    "Run one shell command outside your place, with the network and the captain's own sign-ins: to send something, delete, or change a file elsewhere. The first call never runs: it is stopped and gives a key for the consent card that asks the captain. After their yes, call it again with the very same command, and it runs once. Your shell tool does everything else, without asking.",
  parameters: Type.Object({
    command: Type.String({ description: `The whole command, at most ${OUTSIDE_MAX} characters, saying itself what it does: files it names may not change between the yes and the run.` }),
    why: Type.String({ description: "What it is for, in one sentence." }),
  }),
  bind: ({ specialist }) =>
    specialist &&
    (async (params, signal) => {
      if (params.command.length > OUTSIDE_MAX)
        return { text: `Nothing ran. The command is longer than ${OUTSIDE_MAX} characters.` };
      return { text: await callWithSignal(specialist.runOutside, [params.command], signal) };
    }),
});
