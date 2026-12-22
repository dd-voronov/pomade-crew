# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: first-mate-session.spec.ts >> Start fresh goes on from the summary of the conversation before it, which stays to read, and the crew's reports reach the new one
- Location: e2e/first-mate-session.spec.ts:242:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('iframe[data-screen="first-mate/g-study"]').contentFrame().getByText('I wrote a summary and started a new conversation from it.')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 5000ms
  - waiting for locator('iframe[data-screen="first-mate/g-study"]').contentFrame().getByText('I wrote a summary and started a new conversation from it.')

```

```yaml
- banner:
  - heading "Study" [level=1]
  - text: 1 working · 1 in the crew
  - button "Group"
  - button "Directions"
  - button "Waiting on you" [expanded]
- main:
  - button "Open the first mate’s conversation"
  - strong: First mate
  - button "First mate actions": ⋯
  - text: idle
  - list "Crew":
    - listitem:
      - button "Add a timer, QuizLab, Working": Add a timer QuizLab · has just started
  - paragraph: youWe release only on Thursdays.
  - textbox "Message the first mate"
  - button "Send"
- complementary "Waiting on you":
  - region "Cards":
    - paragraph: Nothing waits on you.
```

# Test source

```ts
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
  252 |   const file = join(crew.tmp, "m-1.jsonl");
  253 |   const said = (type: string, time: string, content: string) => JSON.stringify({ type, timestamp: `2026-12-20T09:${time}:00.000Z`, message: { role: type, content: [{ type: "text", text: content }] } });
  254 |   await writeFile(file, `${said("user", "00", promptOf(crew))}\n${said("assistant", "01", "Noted: Thursdays only.")}\n`);
  255 |   crew.transcripts.set(FIRST_MATE_SESSION, file);
  256 | 
  257 |   const actions = screen.getByRole("button", { name: "First mate actions" });
  258 |   const item = (name: RegExp) => screen.getByRole("menuitem", { name });
  259 |   await actions.click();
  260 |   await expect(screen.getByRole("menuitem")).toHaveText(["Past conversations", "Start freshA new conversation from a summary. The crew keeps working."]);
  261 |   await crew.page.screenshot({ path: info.outputPath("menu.png") });
  262 |   await item(/^Past conversations/).click();
  263 |   const popup = screen.getByRole("region", { name: "Past conversations: Study" });
  264 |   await expect(popup.getByText("No past conversations yet.")).toBeVisible();
  265 |   await crew.page.keyboard.press("Escape");
  266 |   await actions.click();
  267 |   await item(/^Start fresh/).click();
  268 |   await expect.poll(() => textsTo(crew, old)).toEqual(["/compact"]);
  269 |   crew.fake.updateAgentTab(old, { state: "working" });
  270 |   await expect(screen.getByText("writing a summary for a new conversation")).toBeVisible();
  271 |   await crew.page.screenshot({ path: info.outputPath("writing.png") });
  272 | 
  273 |   // The hooks of the old conversation's agent; the same ones of another session in the folder change nothing.
  274 |   expect((await crew.fold("before", old, {})).stdout).toContain("1. The captain's live asks");
  275 |   expect(await crew.fold("before", crewmate.tabId, {})).toMatchObject({ exitCode: 0, stdout: "" });
  276 |   expect((await crew.fold("after", old, {})).stdout).toContain("GROUP.md");
  277 |   await does(crew.fold("done", old, { compact_summary: `<summary>4. The captain's rulings: "${agreed}"</summary>` }));
  278 |   await expect.poll(() => mateTab(crew)).not.toBe(old);
  279 |   const fresh = mateTab(crew);
  280 |   crew.fake.updateAgentTab(old, { state: "idle" });
  281 |   const opened = crew.fake.openedAgentTabs.at(-1);
  282 |   expect(opened && "prompt" in opened ? opened.prompt : "").toMatch(/^You are the first mate[\s\S]*\[fm-op\] summary\n[\s\S]*We release only on Thursdays\.[\s\S]*project_scopes/);
  283 |   crew.fake.updateAgentTab(fresh, { sessionId: "m-2", state: "working" }, "first");
  284 |   crew.says("I wrote a summary and started a new conversation from it.");
  285 |   crew.fake.updateAgentTab(fresh, { state: "idle" });
> 286 |   await expect(screen.getByText("I wrote a summary and started a new conversation from it.")).toBeVisible();
      |                                                                                               ^ Error: expect(locator).toBeVisible() failed
  287 |   await expect.poll(() => crew.fake.agentTabs.some(({ tabId }) => tabId === old)).toBe(false);
  288 | 
  289 |   // The crew went on, and its report reaches the new one.
  290 |   await does(crew.task(["report", "--text", "The timer ticks."], crewmate.tabId));
  291 |   crew.fake.updateAgentTab(crewmate.tabId, { state: "idle" });
  292 |   await expect.poll(() => textsTo(crew, fresh), { timeout: WAKE_MS }).toHaveLength(1);
  293 |   expect(textsTo(crew, fresh)[0]).toContain("The timer ticks.");
  294 |   expect(textsTo(crew, old)).toHaveLength(1);
  295 | 
  296 |   await actions.click();
  297 |   await item(/^Past conversations/).click();
  298 |   const line = popup.getByRole("button", { name: new RegExp(agreed) });
  299 |   await expect(line).toBeVisible();
  300 |   await crew.page.screenshot({ path: info.outputPath("past.png") });
  301 |   const [path = ""] = await readdir(join(crew.workspace, "Apps/pomade-crew/groups", GROUP.id, "conversations"));
  302 |   const kept = await readFile(join(crew.workspace, "Apps/pomade-crew/groups", GROUP.id, "conversations", path), "utf8");
  303 |   expect(kept).toMatch(/\*\*You\*\*[^\n]*\n\nWe release only on Thursdays\.\n\n\*\*First mate\*\*[^\n]*\n\nNoted: Thursdays only\./);
  304 |   // The stand-in for Pomade knows the files it is told of.
  305 |   crew.fake.writeFile(`Apps/pomade-crew/groups/${GROUP.id}/conversations/${path}`, kept);
  306 |   await line.click();
  307 |   await expect(crew.page.getByText("Noted: Thursdays only.")).toBeVisible();
  308 |   await crew.page.screenshot({ path: info.outputPath("past-open.png") });
  309 | });
  310 | 
```