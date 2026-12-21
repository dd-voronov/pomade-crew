import { Type } from "../../../local/typebox.ts";
import {
  READ_MAX_LINES,
  SEARCH_MAX_RESULTS,
  SEARCH_SKIPPED_FOLDERS,
} from "../workspace/projectReads";

/**
 * The first mate's reads of a project's folder (docs/axi-commands.md, "The
 * first mate's commands"). They are served only as verbs of its command
 * tool, never as typed tools: a first mate whose commands are off hands a
 * read to a crewmate as before. When to read rather than hand the ask on is
 * the first mate's judgment, said once, in the read's own description.
 */

export const READ_PROJECT_FILE_TOOL = "read_project_file";
export const SEARCH_PROJECT_TOOL = "search_project";


const PROJECT_PARAM = Type.String({
  description: "The project's repo id from the context block, or its name",
});


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 54
  {
    name: READ_PROJECT_FILE_TOOL,
    label: "Read a project file",
    description: [
      "Read a text file in a project's folder yourself.",
      "When the ask names its files, or a few reads settle it, read them and answer it on your own card; a wider survey, anything that changes a file and anything that needs a program run go to a crewmate as before.",
      `It only reads, only inside the project's folder, at most ${READ_MAX_LINES} lines at a time: give from and to for a part of a longer file.`,
      "The project's own instructions file, such as AGENTS.md, is not read for you: read it too when the answer depends on how the project works.",
    ].join(" "),
    parameters: Type.Object({
      project: PROJECT_PARAM,
      path: Type.String({ description: "The file's path in the project's folder" }),
      from: Type.Optional(
        Type.Integer({ minimum: 1, description: "The first line to read; 1 when absent" }),
      ),
      to: Type.Optional(
        Type.Integer({ minimum: 1, description: "The last line to read; the end when absent" }),
      ),
    }),
  },
  // upstream line 99
  {
    name: SEARCH_PROJECT_TOOL,
    label: "Search a project",
    description: [
      "Search a project's folder for the few files an ask turns on: file names by a glob pattern, file text by a regular expression, or both, for text in the files whose names match.",
      `It only reads, never follows a link, skips ${SEARCH_SKIPPED_FOLDERS.join(" and ")} and lists at most ${SEARCH_MAX_RESULTS} results; give under to search one folder.`,
    ].join(" "),
    parameters: Type.Object({
      project: PROJECT_PARAM,
      names: Type.Optional(
        Type.String({
          description:
            "A glob pattern, such as *.md or src/**/*.ts; with no / it matches a file's own name",
        }),
      ),
      text: Type.Optional(
        Type.String({
          description:
            "A regular expression a matching line holds; start it with (?i) to match in any case",
        }),
      ),
      under: Type.Optional(
        Type.String({
          description: "A folder in the project to search; the whole folder when absent",
        }),
      ),
    }),
  },
];
