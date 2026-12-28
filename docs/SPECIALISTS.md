# Specialists

A specialist is a crewmate with a role of its own, such as a tax advisor or a lawyer: with its own instructions, skills, tools and results.
You make one as a folder in your workspace. Crew ships none and never makes one itself. They work in Crew's own sessions
(`"sessions": "own"` in the settings), not in the mode that works in Pomade's terminals.

## The folder

```
Agents/Crew-specialists/tax-advisor/
├── CLAUDE.md          who it is and how it works; needed
├── specialist.json    who may start it and what it may use; needed
├── skills/<name>/SKILL.md   skills of its own, if any
└── notes.md           what it learned; Crew adds to it, you may change or delete anything
```

The folder's name is the specialist's name: letters, digits, `-` and `_`.

It reads this `CLAUDE.md` in place of the project's, which is written for crewmates that build. What you wrote for all agents of the crew, in
`Agents/Crew-agent/CLAUDE.md` and in the workspace's own folder, holds for it too, as [own-sessions.md](user-guide/own-sessions.md) says. Crew reads the
folder anew each time a session opens, so a change holds from the next one.

`specialist.json`:

```json
{
  "format": 1,
  "for": "Taxes of a small business in Spain: questions, letters, forms.",
  "projects": ["Projects/QuizLab"],
  "where": "folder",
  "folder": "taxes",
  "card": "The sources with their dates, and what you are not sure of."
}
```

| Field | What it says | Without it |
|---|---|---|
| `format` | always `1` | a fault |
| `for` | one line, at most 200 characters: what it is for. The Group Leader picks by it | a fault |
| `groups` | the ids of the groups whose crew may start it | every group |
| `projects` | paths from the workspace's folder; it can be started only for these | every project |
| `tools` | what it looks things up with: `web`, `github` (reading only). `browser` is accepted and not given yet | `["web"]` |
| `model` | `low`, `medium` or `high`: how hard its tasks are, by which its model is chosen | chosen for each task |
| `where` | where it writes, unless the task says otherwise; see below | `worktree` in a project with git, `folder` in one without, `none` without a project |
| `folder` | a folder inside the project, the only one it works in with `where: folder` | the whole project |
| `card` | what you want on its result card, at most 1000 characters | nothing |

A folder with a fault is left out and named in Crew's log with what is wrong; the others stay. A field that Crew does not know is a
fault too, for it may be a limit that was misspelt. A skill with a fault is left out by itself.

## Where it writes

- `worktree`: a working copy of its own. Its files go into the project when you accept the result.
- `folder`: the project's folder itself. One task at a time works there, so others wait for their turn. Never the workspace's own folder, `Agents` or `Apps`.
- `none`: it changes no file; the card is the answer.

## What it does by itself, and what waits for your yes

By itself it reads any file on this Mac, searches the web and opens pages, writes documents in its place, runs shell commands that
stay in its place and reach no network, commits its files, and starts helpers and programs for research.

It asks you on a card before it sends anything out, deletes something in the project's folder, or changes a file outside its place. In its own
working copy it may delete, and you see that on the result's card. The card shows the exact command. Your yes lets it run once; if
the command or a file it names has changed since, it asks again. No Group Leader, team lead or setting can say this yes for you.

What the gate does not hold:

- The address of a web page can itself carry words out, and it may open any page. Don't give a specialist the web if it must not be able to.
- In the project's folder it can overwrite a document or empty it, though not delete it. Git has the earlier version of what was committed.
- A script that you allow runs as you do. The card shows the command and binds the files it names, not what those call in turn.
- A file that already has a second name (a hard link) elsewhere can be changed there by a shell command.

## How its task ends

It shows one card with the result. **Accept** closes the task, and from a working copy brings the files in. With **Ask for changes** it goes on. Its report alone
never closes the task. If it proposes a note for its later tasks, the card shows the note, and Accept adds it to `notes.md`.
