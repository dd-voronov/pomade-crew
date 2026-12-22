# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: first-mate-session.spec.ts >> one request that touches two projects is split, delivered and reported back as cards
- Location: e2e/first-mate-session.spec.ts:78:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "done"
Received: "active"

Call Log:
- Timeout 5000ms exceeded while waiting on the predicate
```

# Page snapshot

```yaml
- generic [ref=e1]:
  - navigation "App strip" [ref=e2]:
    - button "Crew" [pressed] [ref=e3] [cursor=pointer]
  - generic [ref=e4]:
    - generic [ref=e5]: Crew
    - iframe [ref=e6]:
      - region "Cards" [ref=f1e3]:
        - generic [ref=f1e4]:
          - heading "Waiting on you" [level=1] [ref=f1e5]
          - generic [ref=f1e6]: "1"
          - button "Crew settings" [ref=f1e8] [cursor=pointer]:
            - img [ref=f1e9]
        - list [ref=f1e13]:
          - listitem [ref=f1e14]:
            - button "Merge The price list in quizlab QUIZ-1 Show the price list 00:11" [ref=f1e15] [cursor=pointer]:
              - generic [ref=f1e17]:
                - generic [ref=f1e18]:
                  - generic [ref=f1e19]: Merge
                  - generic "The price list in quizlab" [ref=f1e20]
                - generic [ref=f1e21]:
                  - generic "QUIZ-1 Show the price list" [ref=f1e22]
                  - generic "23 Dec 2026, 00:11" [ref=f1e23]: 00:11
  - generic [ref=e7]:
    - tablist [ref=e8]:
      - button "+" [ref=e9] [cursor=pointer]
    - paragraph [ref=e11]: No Crew tab open
  - iframe [active] [ref=e12]:
    - generic [ref=f2e3]:
      - banner [ref=f2e4]:
        - heading "Study" [level=1] [ref=f2e5]
        - generic [ref=f2e6]: 0 working · 2 in the crew
        - button "Group" [ref=f2e7] [cursor=pointer]
        - button "Directions" [ref=f2e8] [cursor=pointer]
        - button "Waiting on you 1" [expanded] [ref=f2e9] [cursor=pointer]:
          - text: Waiting on you
          - generic [ref=f2e10]: "1"
      - generic [ref=f2e11]:
        - main [ref=f2e12]:
          - generic [ref=f2e13]:
            - generic [ref=f2e15]:
              - img
              - generic [ref=f2e16]:
                - button "Open the first mate’s conversation" [ref=f2e17] [cursor=pointer]:
                  - img [ref=f2e18]
                - generic [ref=f2e22]:
                  - strong [ref=f2e23]: First mate
                  - button "First mate actions" [ref=f2e24] [cursor=pointer]: ⋯
                - generic [ref=f2e25]: idle
              - list "Crew":
                - listitem [ref=f2e26]:
                  - button "Export the price list, Bakery, Its session is closed" [ref=f2e27] [cursor=pointer]:
                    - generic [ref=f2e29]: BA
                    - generic [ref=f2e30]:
                      - generic [ref=f2e31]: Export the price list
                      - generic [ref=f2e32]: Bakery · Closed · The price list of bakery is ready.
                - listitem [ref=f2e33]:
                  - button "Show the price list, QuizLab, Finished, needs your approval" [ref=f2e34] [cursor=pointer]:
                    - generic [ref=f2e35]:
                      - generic [ref=f2e36]: QU
                      - generic [ref=f2e37]: ✓
                    - generic [ref=f2e38]:
                      - generic [ref=f2e39]: Show the price list
                      - generic [ref=f2e40]: QuizLab · waits for your approval
            - group "Open popups" [active] [ref=f2e41]:
              - article "The price list in quizlab" [ref=f2e46]:
                - generic [ref=f2e47]:
                  - generic [ref=f2e48]:
                    - generic [ref=f2e49]: Merge
                    - button "QUIZ-1 · QuizLab" [ref=f2e50] [cursor=pointer]
                    - button "Open terminal" [ref=f2e51] [cursor=pointer]
                    - button "Whole area" [ref=f2e52] [cursor=pointer]: ⤢
                    - button "Put aside" [ref=f2e53] [cursor=pointer]: –
                  - generic [ref=f2e54]:
                    - heading "The price list in quizlab" [level=1] [ref=f2e55]
                    - generic [ref=f2e56]:
                      - generic:
                        - generic:
                          - generic:
                            - img:
                              - generic: Blast radius
                              - generic: Behavior
                              - generic: Undo
                              - generic: Evidence
                              - generic: Sensitivity
                              - generic: Novelty
                              - generic: Dependencies
                            - 'button "Blast radius: some: a few areas" [ref=f2e57]'
                            - 'button "Behavior: nothing, or a defect corrected" [ref=f2e58]'
                            - 'button "Undo: revert and done" [ref=f2e59]'
                            - 'button "Evidence: tests only" [ref=f2e60]'
                            - 'button "Sensitivity: sign-ins, keys, payments or a release" [ref=f2e61]'
                            - 'button "Novelty: edits well-trodden code" [ref=f2e62]'
                            - 'button "Dependencies: none" [ref=f2e63]'
                  - region "Card" [ref=f2e65]:
                    - iframe [ref=f2e67]:
                      - generic [active] [ref=f6e1]:
                        - heading "Why" [level=3] [ref=f6e3]
                        - paragraph [ref=f6e4]: A customer saw only "Something is wrong" when a field was off, and the form lost what they typed when a step failed.
                        - heading "What changed" [level=3] [ref=f6e5]
                        - list [ref=f6e6]:
                          - listitem [ref=f6e7]: The form checks each field as the customer leaves it, and says what to fix in plain words.
                          - listitem [ref=f6e8]:
                            - text: Prices on the form come from the shared formatter, so
                            - code [ref=f6e9]: 12,50 €
                            - text: reads the same here and in the basket.
                          - listitem [ref=f6e10]: The pickup time list no longer offers hours when the bakery is closed.
                          - listitem [ref=f6e11]: A failed payment returns to the form with every field still filled in.
                        - heading "Before" [level=3] [ref=f6e12]
                        - paragraph [ref=f6e13]: One red line above the form, whatever was wrong. A failed payment opened an empty form.
                        - heading "After" [level=3] [ref=f6e14]
                        - paragraph [ref=f6e15]: The words stand beside the field they are about, and the form keeps what was typed.
                        - heading "What I checked" [level=3] [ref=f6e16]
                        - list [ref=f6e17]:
                          - listitem [ref=f6e18]: 64 unit tests and 9 form tests pass.
                          - listitem [ref=f6e19]: Filled the form by hand in the preview with a wrong postcode, an empty phone and a past pickup time.
                          - listitem [ref=f6e20]:
                            - strong [ref=f6e21]: "Not checked:"
                            - text: a real payment. The preview has no payment keys, so no order went through end to end.
                        - heading "What to look at" [level=3] [ref=f6e22]
                        - paragraph [ref=f6e23]: The address and phone are read before payment to check the delivery area. They are not saved until the order is paid, but this is the part worth a second pair of eyes.
                        - group [ref=f6e24]:
                          - generic "How to take it back" [ref=f6e25] [cursor=pointer]
                        - region "After merging, you need to…" [ref=f6e27]:
                          - paragraph [ref=f6e28]: After merging, you need to…
                          - list [ref=f6e29]:
                            - listitem [ref=f6e30]:
                              - text: Place one test order · the live shop
                              - paragraph [ref=f6e31]: Only a real payment shows the whole path works. Refund it from the payments page afterwards.
                              - paragraph [ref=f6e32]: "Why only you: It takes your own card"
                  - textbox "Anything to add?" [ref=f2e69]
                  - generic [ref=f2e70]:
                    - status
                    - button "Discard" [ref=f2e71] [cursor=pointer]
                    - button "Merge the branch" [ref=f2e72] [cursor=pointer]
              - button "Clear" [ref=f2e74] [cursor=pointer]
          - generic [ref=f2e75]:
            - paragraph [ref=f2e77]: youShow the price list in the quiz, and have the bakery export it.
            - paragraph [ref=f2e79]: first mateTwo crewmates started, one in each project.
            - generic [ref=f2e80]:
              - textbox "Message the first mate" [ref=f2e81]
              - button "Send" [ref=f2e82] [cursor=pointer]
        - complementary "Waiting on you" [ref=f2e83]:
          - region "Cards" [ref=f2e84]:
            - generic [ref=f2e85]:
              - list [ref=f2e86]:
                - listitem [ref=f2e87]:
                  - button "Merge The price list in quizlab QuizLab 00:11" [ref=f2e88] [cursor=pointer]:
                    - generic [ref=f2e90]:
                      - generic [ref=f2e91]:
                        - generic [ref=f2e92]: Merge
                        - generic "The price list in quizlab" [ref=f2e93]
                      - generic [ref=f2e94]:
                        - generic "QuizLab" [ref=f2e95]
                        - generic "23 Dec 2026, 00:11" [ref=f2e96]: 00:11
              - button "Answered 2" [ref=f2e97] [cursor=pointer]:
                - img [ref=f2e98]
                - generic [ref=f2e100]: Answered
                - generic [ref=f2e101]: "2"
  - text: The fake host's relay closed
```

# Test source

```ts
  51  | };
  52  | const textsTo = (crew: CrewWorld, tabId: string): string[] => crew.fake.sentAgentTexts.filter((sent) => sent.tabId === tabId).map(({ text }) => text);
  53  | /** The terminal of the first mate, which is in no project. */
  54  | const env = (tabId: string): Record<string, string> => ({ POMADE_TAB_ID: tabId, POMADE_PROJECT_ID: "__workspace__" });
  55  | 
  56  | async function does(ran: Promise<Finished>): Promise<string> {
  57  |   const done = await ran;
  58  |   expect(done, done.stdout).toMatchObject({ exitCode: 0 });
  59  |   return done.stdout;
  60  | }
  61  | 
  62  | /** The Owner's first message, and the session it starts, at work on it. */
  63  | async function begin(crew: CrewWorld, screen: FrameLocator, text: string): Promise<string> {
  64  |   await tell(screen, text);
  65  |   await expect.poll(() => mateTab(crew)).not.toBe("");
  66  |   const tabId = mateTab(crew);
  67  |   crew.fake.updateAgentTab(tabId, { sessionId: FIRST_MATE_SESSION, state: "working" }, "first");
  68  |   return tabId;
  69  | }
  70  | 
  71  | type Task = { key: string; status: string; worktreeDir: string; crewmate: { tabId: string } };
  72  | async function taskIn(crew: CrewWorld, project: string): Promise<Task> {
  73  |   const folder = join(crew.tasks, `project-${project}`);
  74  |   const [name = ""] = await readdir(folder);
  75  |   return JSON.parse(await readFile(join(folder, name, "task.json"), "utf8")) as Task;
  76  | }
  77  | 
  78  | test("one request that touches two projects is split, delivered and reported back as cards", async ({ crew }) => {
  79  |   test.slow();
  80  |   const screen = await screenOf(crew);
  81  |   await expect(screen.getByText("starts with your first message")).toBeVisible();
  82  |   const request = "Show the price list in the quiz, and have the bakery export it.";
  83  |   const mate = await begin(crew, screen, request);
  84  |   await expect(screen.getByText(request)).toBeVisible();
  85  |   const prompt = promptOf(crew);
  86  |   expect(prompt).toMatch(/^You are the first mate of the group "Study" in Crew\./);
  87  |   const message = /\[captain\] (message:[0-9a-f]+)\n/.exec(prompt)?.[1] ?? "";
  88  |   const instructions = /follow them: (.+)\.\n/.exec(prompt)?.[1] ?? "";
  89  |   expect(await readFile(instructions, "utf8")).toContain("How this works in Crew.");
  90  | 
  91  |   // Split: a task in each project, and none without one named.
  92  |   const brief = ["--goal", "It is done as asked.", "--user-words", request];
  93  |   expect(await crew.crew(["start", "--title", "Export the price list", ...brief], env(mate))).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Name the project of this work") });
  94  |   await does(crew.crew(["start", "--project", "bakery", "--title", "Export the price list", ...brief], env(mate)));
  95  |   await does(crew.crew(["start", "--project", "quizlab", "--title", "Show the price list", ...brief], env(mate)));
  96  |   crew.says("Two crewmates started, one in each project.");
  97  |   crew.fake.updateAgentTab(mate, { state: "idle" });
  98  |   await expect(screen.getByText("Two crewmates started, one in each project.")).toBeVisible();
  99  | 
  100 |   // Each does its part and reports; the two reports are one wake.
  101 |   const sessions = { bakery: CREWMATE_SESSION, quizlab: SECOND_SESSION };
  102 |   for (const [project, sessionId] of Object.entries(sessions)) {
  103 |     const { crewmate, worktreeDir } = await taskIn(crew, project);
  104 |     crew.fake.updateAgentTab(crewmate.tabId, { sessionId, state: "working" }, "first");
  105 |     await expect.poll(async () => (await taskIn(crew, project)).crewmate).toMatchObject({ sessionId });
  106 |     const worktree = join(crew.workspace, worktreeDir);
  107 |     await writeFile(join(worktree, "prices.txt"), "rye 4\n");
  108 |     await crew.git("-C", worktree, "add", ".");
  109 |     await crew.git("-C", worktree, "commit", "-qm", "feat: the price list");
  110 |     // A crewmate changes no task, by any of the commands.
  111 |     expect(await crew.crew(["start", "--title", "More", ...brief], { POMADE_TAB_ID: crewmate.tabId, POMADE_PROJECT_ID: project })).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("Tasks are the first mate's") });
  112 |   }
  113 |   for (const project of Object.keys(sessions)) {
  114 |     const { crewmate } = await taskIn(crew, project);
  115 |     await does(crew.task(["report", "--text", `The price list of ${project} is ready.`], crewmate.tabId));
  116 |     crew.fake.updateAgentTab(crewmate.tabId, { state: "idle" });
  117 |   }
  118 |   await expect.poll(() => textsTo(crew, mate), { timeout: WAKE_MS }).toHaveLength(1);
  119 |   const [woken = ""] = textsTo(crew, mate);
  120 |   for (const project of Object.keys(sessions)) expect(woken).toContain(`The price list of ${project} is ready.`);
  121 |   expect(woken).toContain("delivery: changes");
  122 |   expect(woken).not.toContain("project_scopes");
  123 | 
  124 |   // Their merge cards are the Owner's turn, and wake nobody.
  125 |   for (const project of Object.keys(sessions)) {
  126 |     const { crewmate } = await taskIn(crew, project);
  127 |     crew.fake.updateAgentTab(crewmate.tabId, { state: "working" });
  128 |     const { stdout } = await crew.card(["emit", "--title", `The price list in ${project}`, ...MERGE.slice(MERGE.indexOf("--body"))], { POMADE_TAB_ID: crewmate.tabId, POMADE_PROJECT_ID: project });
  129 |     expect(stdout).toContain("Card shown");
  130 |     crew.fake.updateAgentTab(crewmate.tabId, { state: "idle" });
  131 |   }
  132 | 
  133 |   // Reported back: its own card beside those of the crew, answered like any other.
  134 |   expect(textsTo(crew, mate)).toHaveLength(1);
  135 |   crew.fake.updateAgentTab(mate, { state: "working" });
  136 |   await does(crew.card(["emit", "--id", "result", "--title", "Both parts are ready", "--body", "<p>Merge the bakery first.</p>", "--actions-json", '[{"id":"tell","label":"Tell me when it is in","default":true},{"id":"fine","label":"Fine"}]'], env(mate)));
  137 |   crew.fake.updateAgentTab(mate, { state: "idle" });
  138 |   const waiting = screen.getByRole("complementary", { name: "Waiting on you" });
  139 |   for (const name of [/The price list in bakery/, /The price list in quizlab/, /Both parts are ready/]) await expect(waiting.getByRole("button", { name })).toBeVisible();
  140 |   await expect.poll(() => crew.fake.groupRowCounts).toEqual({ [GROUP.id]: 3 });
  141 |   await waiting.getByRole("button", { name: /Both parts are ready/ }).click();
  142 |   const card = screen.getByRole("article", { name: "Both parts are ready" });
  143 |   await expect(screen.getByText("First mate · Study")).toBeVisible();
  144 |   await card.getByRole("button", { name: "Tell me when it is in" }).click();
  145 |   await expect.poll(() => textsTo(crew, mate).at(-1)).toMatch(/\[captain\] answer\n\n[\s\S]*Tell me when it is in/);
  146 | 
  147 |   // Delivered: the Owner merges on the crewmate's card, and the first mate reads it with its next turn.
  148 |   const merge = screen.getByRole("article", { name: "The price list in bakery" });
  149 |   await waiting.getByRole("button", { name: /The price list in bakery/ }).click();
  150 |   await merge.getByRole("button", { name: "Merge the branch", exact: true }).click();
> 151 |   await expect.poll(async () => (await taskIn(crew, "bakery")).status).toBe("done");
      |                                                                        ^ Error: expect(received).toBe(expected) // Object.is equality
  152 |   expect(textsTo(crew, mate)).toHaveLength(2);
  153 | 
  154 |   // Words of the Owner's close a task only where Crew finds them.
  155 |   const { key } = await taskIn(crew, "quizlab");
  156 |   const settle = ["settle", "--task-id", key, "--mode", "done", "--captain-words", "Leave it.", "--closing-sentence", "The Owner left it."];
  157 |   expect(await crew.crew(settle, env(mate))).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("counts only with") });
  158 |   expect(await crew.crew([...settle, "--from", "message:0000"], env(mate))).toMatchObject({ exitCode: 1 });
  159 |   await tell(screen, "Is it in?");
  160 |   await expect.poll(() => textsTo(crew, mate)).toHaveLength(3);
  161 |   expect(textsTo(crew, mate).at(-1)).toMatch(/captain_resolutions[\s\S]*The price list in bakery[\s\S]*Is it in\?$/);
  162 |   expect(await does(crew.crew(["direction", "add", "--scope", "group", "--text", "Export prices from the bakery.", "--from", message], env(mate)))).not.toContain("not heard from the captain");
  163 |   await does(crew.crew([...settle, "--from", message], env(mate)));
  164 |   expect((await taskIn(crew, "quizlab")).status).toBe("done");
  165 | });
  166 | 
  167 | test("after a restart nothing goes to the first mate until the Owner writes, and the same conversation goes on", async ({ crew }) => {
  168 |   test.slow();
  169 |   const first = await begin(crew, await screenOf(crew), "Hello");
  170 |   await does(crew.crew(["start", "--project", "quizlab", "--title", "Add a timer", "--goal", "It ticks."], env(first)));
  171 |   crew.fake.updateAgentTab(first, { state: "idle" });
  172 |   const { crewmate } = await taskIn(crew, "quizlab");
  173 |   crew.fake.updateAgentTab(crewmate.tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
  174 |   await expect.poll(async () => (await taskIn(crew, "quizlab")).crewmate).toMatchObject({ sessionId: CREWMATE_SESSION });
  175 | 
  176 |   await crew.restartWindow("run-2");
  177 |   const tabId = mateTab(crew);
  178 |   crew.fake.updateAgentTab(tabId, { state: "idle" });
  179 |   const again = crew.fake.agentTabs.find(({ sessionId }) => sessionId === CREWMATE_SESSION)?.tabId ?? "";
  180 |   crew.fake.updateAgentTab(again, { state: "working" });
  181 |   await does(crew.task(["report", "--text", "The timer ticks."], again));
  182 |   crew.fake.updateAgentTab(again, { state: "idle" });
  183 |   const screen = await screenOf(crew);
  184 |   await expect(screen.getByText("reads the news of its crew with your next message")).toBeVisible();
  185 |   // eslint-disable-next-line playwright/no-wait-for-timeout -- nothing must come: longer than news is gathered
  186 |   await crew.page.waitForTimeout(4000);
  187 |   expect(crew.fake.sentAgentTexts).toEqual([]);
  188 | 
  189 |   await tell(screen, "What is new?");
  190 |   await expect.poll(() => textsTo(crew, tabId)).toHaveLength(1);
  191 |   expect(textsTo(crew, tabId)[0]).toMatch(/The timer ticks\.[\s\S]*What is new\?$/);
  192 |   expect(crew.fake.openedAgentTabs).toEqual([]);
  193 | });
  194 | 
  195 | test("the Owner's words to a crewmate wait for the first mate's next turn, and its card changes GROUP.md on their yes alone", async ({ crew }) => {
  196 |   test.slow();
  197 |   const screen = await screenOf(crew);
  198 |   const mate = await begin(crew, screen, "Hello");
  199 |   await does(crew.crew(["start", "--project", "quizlab", "--title", "Add a timer", "--goal", "It ticks."], env(mate)));
  200 |   const { key, crewmate } = await taskIn(crew, "quizlab");
  201 |   crew.fake.updateAgentTab(crewmate.tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
  202 | 
  203 |   // Its own card, one of an agent of the Owner's own, and a change that does not fit the document.
  204 |   const file = join(crew.workspace, "Apps/pomade-crew/groups", GROUP.id, "GROUP.md");
  205 |   const before = await readFile(file, "utf8");
  206 |   const proposal = (inForce: string): string[] => [
  207 |     "emit", "--title", "Say how prices are written?", "--body",
  208 |     `<figure data-inf-wording><blockquote data-inf-before>${inForce}</blockquote><blockquote data-inf-after>## Agreed for all of them\n\nPrices are whole cents.</blockquote></figure>`,
  209 |     "--actions-json", '[{"id":"change-group-document","label":"Change GROUP.md","default":true},{"id":"leave","label":"Leave it"}]',
  210 |   ];
  211 |   expect(await crew.crew(["direction", "add", "--scope", "group", "--text", "x", "--from", "message:0000"], env(mate))).toMatchObject({ exitCode: 1 });
  212 |   expect(await crew.card(proposal("## Agreed for some"), env(mate))).toMatchObject({ exitCode: 1, stdout: expect.stringContaining("nowhere") });
  213 |   await does(crew.card(proposal("## Agreed for all of them"), env(mate)));
  214 |   await crew.put(DECISION);
  215 |   const waiting = screen.getByRole("complementary", { name: "Waiting on you" });
  216 |   await expect(waiting.getByRole("button", { name: /Say how prices/ })).toBeVisible();
  217 |   await expect(waiting.getByRole("button", { name: /flour supplier/ })).toBeHidden();
  218 |   await expect.poll(() => crew.fake.groupRowCounts).toEqual({ [GROUP.id]: 1 });
  219 |   expect(await readFile(file, "utf8")).toBe(before);
  220 | 
  221 |   // The Owner, in a terminal of their own.
  222 |   crew.fake.updateAgentTab(mate, { state: "idle" });
  223 |   await does(crew.crew(["send", key, "Make it red."], { POMADE_TAB_ID: "term-1" }));
  224 |   await expect.poll(() => textsTo(crew, crewmate.tabId).at(-1)).toContain("Make it red.");
  225 |   // eslint-disable-next-line playwright/no-wait-for-timeout -- nothing must come: longer than news is gathered
  226 |   await crew.page.waitForTimeout(4000);
  227 |   expect(textsTo(crew, mate)).toEqual([]);
  228 | 
  229 |   // What cannot be typed to it yet is kept, and says so.
  230 |   crew.fake.setAgentDraft(mate, true);
  231 |   await waiting.getByRole("button", { name: /Say how prices/ }).click();
  232 |   await screen.getByRole("article", { name: "Say how prices are written?" }).getByRole("button", { name: "Change GROUP.md" }).click();
  233 |   await expect.poll(() => readFile(file, "utf8")).toBe(before.replace("## Agreed for all of them", "## Agreed for all of them\n\nPrices are whole cents."));
  234 |   await tell(screen, "Go on");
  235 |   await expect(screen.getByText("Not delivered yet. The first mate's input box holds text you have not sent.")).toBeVisible();
  236 |   crew.fake.setAgentDraft(mate, false);
  237 |   await expect.poll(() => textsTo(crew, mate), { timeout: 15_000 }).toHaveLength(1);
  238 |   const [sent = ""] = textsTo(crew, mate);
  239 |   for (const words of ["Make it red.", "Crew put the wording the card shows into the group's document.", "Go on"]) expect(sent).toContain(words);
  240 | });
  241 | 
  242 | test("Start fresh goes on from the summary of the conversation before it, which stays to read, and the crew's reports reach the new one", async ({ crew }, info) => {
  243 |   test.slow();
  244 |   const screen = await screenOf(crew);
  245 |   const agreed = "We release only on Thursdays.";
  246 |   const old = await begin(crew, screen, agreed);
  247 |   await does(crew.crew(["start", "--project", "quizlab", "--title", "Add a timer", "--goal", "It ticks."], env(old)));
  248 |   const { crewmate } = await taskIn(crew, "quizlab");
  249 |   crew.fake.updateAgentTab(crewmate.tabId, { sessionId: CREWMATE_SESSION, state: "working" }, "first");
  250 |   await expect.poll(async () => (await taskIn(crew, "quizlab")).crewmate).toMatchObject({ sessionId: CREWMATE_SESSION });
  251 |   crew.fake.updateAgentTab(old, { state: "idle" });
```