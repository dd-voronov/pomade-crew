// The First Mate's screen over a scripted Crew: what the Owner writes, where it goes, and what they do with it after.

import { expect, type FrameLocator, type Locator, test, type TestInfo } from "@playwright/test";

import type { FolderFile } from "../src/firstMate/api";
import { RELEASES } from "../src/firstMate/whatsNew";
import { ago, type FirstMateStage, withFirstMateStage } from "./support/firstMateStage";
import { aMoment } from "./support/pace";

const fieldOf = (screen: FrameLocator): Locator => screen.getByRole("combobox", { name: "Message the First Mate" });
const press = (screen: FrameLocator, name: string | RegExp): Promise<void> => screen.getByRole("button", { name }).click();
const write = async ({ screen }: FirstMateStage, words: string): Promise<void> => {
  await fieldOf(screen).fill(words);
  await fieldOf(screen).press("Enter");
};
const askedFor = ({ asked }: FirstMateStage, method: string): unknown[] => asked.filter((each) => each.method === `firstMate.${method}`).map(({ params }) => params);
const receipt = (screen: FrameLocator, words: string): Locator => screen.getByRole("status").filter({ hasText: words });
const avatarOf = (screen: FrameLocator): Locator => screen.getByRole("img", { name: /^First Mate/ });
/** A card comes to a group. */
const comes = async ({ kept, tell }: FirstMateStage, groupId: string, id: string, title: string): Promise<void> => {
  kept.groups.find((group) => group.id === groupId)?.cards.push({ id, kind: "merge", title, projectId: "", when: Date.now() });
  await tell();
};
const PANELS = { firstMatePanels: { groups: true, lists: true, tall: null, tab: "requests" } };

test("a message with parts for two groups gets a receipt for each; one that is taken up clears itself, and one that is called back gives its words back", async ({ page }) => {
  await withFirstMateStage(page, "day", async (stage) => {
    const { screen, sort, takeUp } = stage;
    await expect(fieldOf(screen)).toBeFocused();
    await expect(avatarOf(screen)).toHaveAttribute("data-form", "big");
    await fieldOf(screen).fill("A dark theme for the help pages,");
    await fieldOf(screen).press("Shift+Enter");
    await fieldOf(screen).pressSequentially("and shorter invoices.");
    await fieldOf(screen).press("Enter");
    await expect(fieldOf(screen)).toHaveValue("");
    await expect(screen.getByText("Finds out where it belongs…")).toBeVisible();
    await expect.poll(() => askedFor(stage, "send")).toEqual([{ text: "A dark theme for the help pages,\nand shorter invoices." }]);

    await sort({ requests: [{ words: "A dark theme for the help pages", to: "store" }, { words: "Shorter invoices", to: "office" }] });
    await expect(screen.getByText("Finds out where it belongs…")).toHaveCount(0);
    await expect(receipt(screen, "A dark theme")).toContainText("Storefront on its way");
    await expect(receipt(screen, "Shorter invoices")).toContainText("Office on its way");
    await expect(avatarOf(screen)).toHaveAttribute("data-form", "smaller");

    await takeUp(15, "SHOP-42");
    await expect(receipt(screen, "A dark theme")).toContainText("took it up as SHOP-42");
    await expect(receipt(screen, "A dark theme")).toHaveCount(0, { timeout: 8000 });

    await receipt(screen, "Shorter invoices").getByRole("button", { name: "Call back" }).click();
    await expect(fieldOf(screen)).toHaveValue("Shorter invoices");
    await expect(fieldOf(screen)).toBeFocused();
    await expect(receipt(screen, "Shorter invoices")).toHaveCount(0);
  });
});

test("a refused message comes back with its files, before what was written meanwhile", async ({ page }) => {
  await withFirstMateStage(page, "day", async (stage) => {
    const { screen, kept, asked, sort } = stage;
    let release = (): void => undefined;
    kept.holds = new Promise((resolve) => (release = resolve));
    kept.refuses = "Its record could not be written.";
    await screen.locator("input[type=file]").setInputFiles({ name: "prices.csv", mimeType: "text/csv", buffer: Buffer.alloc(3 * 1024 * 1024, "a") });
    const chip = screen.getByRole("button", { name: "Take away prices.csv" });
    await expect(chip).toBeVisible();
    await write(stage, "Use these prices.");
    await expect(chip).toHaveCount(0);
    await fieldOf(screen).pressSequentially("And one more thing");
    release();
    await expect(screen.getByRole("alert")).toHaveText("Its record could not be written.");
    await expect(fieldOf(screen)).toHaveValue("Use these prices.\n\nAnd one more thing");
    await expect(chip).toBeVisible();

    await screen.getByRole("button", { name: "Send", exact: true }).click();
    await expect.poll(() => askedFor(stage, "send").length).toBe(2);
    expect(askedFor(stage, "send")[1]).toMatchObject({ text: "Use these prices.\n\nAnd one more thing", files: [{ name: "prices.csv" }] });
    expect(asked.filter(({ method }) => method === "firstMate.filePart").length).toBeGreaterThan(1);
    await sort({ requests: [{ to: "store" }] });
    await expect(receipt(screen, "Use these prices.")).toContainText("prices.csv");
  });
});

test("the First Mate asks which group a request is for, and what a message is; the Owner may also take it back or talk it over", async ({ page }) => {
  await withFirstMateStage(page, "day", async (stage) => {
    const { screen, sort } = stage;
    const question = screen.getByRole("group", { name: "The First Mate asks" });
    await write(stage, "Remind me of the contract.");
    await sort({ requests: [{ asks: { likely: ["store", "office"], why: "It could be for either." } }] });
    await expect(question).toContainText("Which group is this for? It could be for either.");
    await expect(screen.getByText("1 asks you")).toBeVisible();
    await aMoment(page);
    await question.getByRole("button", { name: "Office" }).click();
    await expect(receipt(screen, "Remind me of the contract.")).toContainText("Office on its way");

    await write(stage, "Something with podcasts");
    await sort({ asks: "It may be an idea or a wish." });
    await expect(question).toContainText("Is this a request or a conversation?");
    await aMoment(page);
    await question.getByRole("button", { name: "Conversation" }).click();
    await expect(screen.getByRole("region", { name: /^Conversation: Something with podcasts/ })).toBeVisible();
    await expect(screen.getByText("What you write goes to C-6")).toBeVisible();
    await fieldOf(screen).press("Escape");

    await write(stage, "Later perhaps");
    await sort({ waits: "Claude Code is not signed in." });
    await expect(question).toContainText("Not passed on yet. Claude Code is not signed in.");
    await aMoment(page);
    await question.getByRole("button", { name: "Don’t send" }).click();
    await expect(fieldOf(screen)).toHaveValue("Later perhaps");
    await expect(question).toHaveCount(0);
  });
});

test("calling back what a group has begun asks once whether its task may be closed, and so does sending it elsewhere", async ({ page }) => {
  await withFirstMateStage(page, "day", async (stage) => {
    const { screen, kept } = stage;
    await fieldOf(screen).press("ArrowUp");
    await press(screen, /The invoices of December/);
    const request = screen.getByRole("region", { name: "Request R-13" });
    await expect(request).toContainText("Went to 🗂️ Office");
    await expect(avatarOf(screen)).toHaveAttribute("data-form", "mini");
    await aMoment(page);
    await request.getByRole("button", { name: "Call back" }).click();
    await expect(request).toContainText("Office has begun with it. OFFI-12 would be closed, its changes are kept.");
    await request.getByRole("button", { name: "Leave it" }).click();
    await expect(request.getByRole("button", { name: "Close OFFI-12" })).toHaveCount(0);
    expect(kept.requests.find(({ number }) => number === 13)?.state).toBe("in-work");

    await aMoment(page);
    await request.getByRole("button", { name: "Send elsewhere" }).click();
    await screen.getByRole("menuitem", { name: /Storefront/ }).click();
    await aMoment(page);
    await request.getByRole("button", { name: "Close OFFI-12" }).click();
    await expect(request).toContainText("You sent it to 🛍️ Storefront");
    await expect(request).toContainText("on its way");

    await aMoment(page);
    await request.getByRole("button", { name: "Call back" }).click();
    await expect(fieldOf(screen)).toHaveValue(/^The invoices of December show the year 2025\. .* how many there were\.$/);
  });
});

test("a conversation goes on in the middle, and its draft goes out as the Owner leaves it, whatever moves meanwhile", async ({ page }) => {
  await withFirstMateStage(page, "two", async (stage) => {
    const { screen, kept, tell } = stage;
    await press(screen, /^Requests/);
    await screen.getByRole("tab", { name: "Requests" }).press("ArrowRight");
    await expect(screen.getByRole("tab", { name: "Conversations" })).toBeFocused();
    await press(screen, /A group for podcasts/);
    const talk = screen.getByRole("region", { name: "Conversation: A group for podcasts" });
    await write(stage, "Yes, and see R-12.");
    await expect(talk.getByRole("listitem", { name: "The First Mate thinks" })).toBeVisible();
    await expect.poll(() => kept.conversations[0]?.messages.length).toBe(3);
    const [conversation] = kept.conversations;
    delete conversation?.answering;
    Object.assign(conversation?.messages[2] ?? {}, { reply: "It is **done**, as R-12 says." });
    await tell();
    await expect(talk.locator("strong")).toHaveText("done");
    expect(askedFor(stage, "send")).toEqual([{ text: "Yes, and see R-12.", conversation: "c5" }]);

    await talk.getByRole("button", { name: "Make a request" }).click();
    const draft = talk.getByRole("textbox", { name: "The request’s text" });
    await expect(draft).toBeFocused();
    await draft.fill("Podcasts in the player");
    await comes(stage, "tools", "n1", "Backups skip what did not change");
    await expect(screen.getByText("3 need you")).toBeVisible();
    await expect(draft).toHaveValue("Podcasts in the player");
    await expect(screen.getByText("Own tools needs you:")).toHaveCount(0);
    await draft.press("Enter");
    await expect(talk).toContainText("Sent as R-15 to 🎵 Music, on its way");
    expect(askedFor(stage, "sendDraft")).toMatchObject([{ conversation: "c5", text: "Podcasts in the player", groupId: "music" }]);

    await talk.getByRole("button", { name: "R-12" }).first().click();
    await expect(screen.getByRole("region", { name: "Request R-12" })).toContainText("Emails greet by name");
  });
});

test("a conversation that began with one message can be a request after all", async ({ page }) => {
  await withFirstMateStage(page, "day", async (stage) => {
    const { screen, sort } = stage;
    await write(stage, "What about gift cards?");
    await sort({ conversation: { title: "Gift cards", reply: "Good for the shop." } });
    const talk = screen.getByRole("region", { name: "Conversation: Gift cards" });
    await expect(talk).toContainText("Good for the shop.");
    await talk.getByRole("button", { name: "Request", exact: true }).click();
    await expect(talk).toHaveCount(0);
    await expect(screen.getByRole("group", { name: "The First Mate asks" })).toContainText("What about gift cards?");
  });
});

test("a press on what waits leads to its card on the group's screen", async ({ page }) => {
  await withFirstMateStage(page, "many", async ({ screen, fake, place }) => {
    await press(screen, "Show the 13 cards that wait around the First Mate");
    const circle = screen.getByRole("group", { name: "13 cards that wait for you, the oldest first" });
    await expect(circle.getByRole("button", { name: "+5 more" })).toBeVisible();
    await expect(circle.getByRole("button", { name: /Water the garden/ })).toBeFocused();
    await circle.getByRole("button", { name: /Which tax applies/ }).click();
    await expect.poll(() => fake.screenOpens.at(-1)?.key).toBe("store");
    expect(fake.screenOpens.at(-1)?.screen).toBe("first-mate");
    expect(fake.screenOpens.at(-1)?.route).toMatch(/^card\/c1\/\d+$/);

    await place.open({ screen: "workspace" });
    await expect(circle).toHaveCount(0);
    await press(screen, /^Groups/);
    await aMoment(page);
    await screen.getByTitle("Open Office’s Group Leader").click();
    await expect.poll(() => fake.screenOpens.at(-1)?.key).toBe("office");
    expect(fake.screenOpens.at(-1)?.route).toMatch(/^from-first-mate\/\d+$/);
  });
});

test("with less motion asked for, the way to a group takes no time", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await withFirstMateStage(page, "two", async ({ screen, fake }) => {
    await press(screen, /^Groups/);
    await aMoment(page);
    await screen.getByRole("button", { name: /Pay with one press/ }).click();
    await expect.poll(() => fake.screenOpens.at(-1)?.route, { timeout: 500 }).toMatch(/^card\/c2\//);
  });
});

test("the panels fold to a line and stretch, the keyboard goes along, and how they stand is kept", async ({ page }) => {
  await withFirstMateStage(page, "many", async ({ screen, fake }) => {
    await press(screen, /^Groups/);
    const groups = screen.getByRole("region", { name: "Groups" });
    await expect(groups.getByRole("button", { name: "Fold Groups" })).toBeFocused();
    await press(screen, /^Requests/);
    const lists = screen.getByRole("region", { name: "Requests and Conversations" });
    await expect(lists).toBeVisible();
    await aMoment(page);
    await groups.getByRole("button", { name: "Stretch to the whole side" }).click();
    await expect(lists).toHaveCount(0);
    await expect.poll(async () => (await groups.boundingBox())?.height).toBeGreaterThan(700);
    expect(fake.state.firstMatePanels).toMatchObject({ groups: true, lists: false, tall: "groups" });
    await groups.getByRole("button", { name: "Fold Groups" }).click();
    await expect(screen.locator("#groups-line")).toBeFocused();
  });
});

test("the panels that were open are open again", async ({ page }) => {
  await withFirstMateStage(page, "many", async ({ screen }) => expect(screen.getByRole("region")).toHaveCount(2), PANELS);
});

test("in a narrow place one panel lies over the middle, and Esc folds it", async ({ page }) => {
  await page.setViewportSize({ width: 440, height: 820 });
  await withFirstMateStage(page, "many", async ({ screen }) => {
    await press(screen, /^Groups/);
    const groups = screen.getByRole("region", { name: "Groups" });
    await expect.poll(async () => (await groups.boundingBox())?.width).toBeGreaterThan(400);
    await fieldOf(screen).press("Escape");
    await expect(groups).toHaveCount(0);
    expect(await screen.locator("html").evaluate((html) => html.scrollWidth <= html.clientWidth)).toBe(true);
  });
});

test("an @ finds requests and conversations, and Esc closes what is in front, one after the other", async ({ page }) => {
  await withFirstMateStage(page, "two", async ({ screen }) => {
    await fieldOf(screen).pressSequentially("Is @");
    const found = screen.getByRole("listbox", { name: "Requests and conversations" });
    await expect(found.getByRole("option")).toHaveCount(6);
    await fieldOf(screen).pressSequentially("podc");
    await expect(found.getByRole("option")).toHaveCount(1);
    await fieldOf(screen).press("Enter");
    await expect(fieldOf(screen)).toHaveValue("Is C-5 ");
    await fieldOf(screen).pressSequentially("@");
    await expect(found).toBeVisible();
    await fieldOf(screen).press("Escape");
    await expect(found).toHaveCount(0);

    await fieldOf(screen).fill("");
    await fieldOf(screen).press("ArrowUp");
    await expect(screen.getByRole("region", { name: "Earlier" })).toBeVisible();
    await press(screen, "Settings");
    await expect(screen.getByRole("region", { name: "Settings" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(screen.getByRole("region", { name: "Settings" })).toHaveCount(0);
    await expect(screen.getByRole("region", { name: "Earlier" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(screen.getByRole("region")).toHaveCount(0);
  });
});

test("a group that begins to need the Owner is told in a line, and only in the corner while they write", async ({ page }) => {
  await withFirstMateStage(page, "day", async (stage) => {
    const { screen } = stage;
    await expect.poll(() => askedFor(stage, "looked").length).toBe(1);
    await comes(stage, "tools", "n1", "Backups skip what did not change");
    await expect(screen.getByRole("button", { name: "Own tools needs you: Merge, Backups skip what did not change" })).toBeVisible();
    await comes(stage, "home", "n2", "Water the garden");
    await expect(screen.getByRole("button", { name: "Own tools and Home need you" })).toBeVisible();
    await fieldOf(screen).fill("Something");
    await comes(stage, "travel", "n3", "Packing lists");
    await expect(screen.getByText("3 need you")).toBeVisible();
    await expect(screen.getByRole("button", { name: /Travel needs you/ })).toHaveCount(0);
    expect(askedFor(stage, "looked")).toHaveLength(1);
    // Leaving is a look too; coming back is the next.
    await stage.place.leave();
    await expect.poll(() => askedFor(stage, "looked").length).toBe(2);
    await stage.place.open({ screen: "workspace" });
    await expect.poll(() => askedFor(stage, "looked").length).toBe(3);
    await expect(fieldOf(screen)).toHaveValue("Something");
  });
});

test("who comes back after a while hears in a line what happened, and what hinders the First Mate stands there too", async ({ page }) => {
  const words = "While you were away: Storefront and Neighbourhood newspaper began to need you, and 1 task got done.";
  await withFirstMateStage(
    page,
    "two",
    async ({ screen, kept, tell }) => {
      await expect(screen.getByText(words)).toBeVisible();
      await fieldOf(screen).press("Escape");
      await expect(screen.getByText(words)).toHaveCount(0);
      kept.hindrance = "Claude Code is not signed in.";
      await tell();
      await expect(screen.getByText("Claude Code is not signed in.")).toBeVisible();
    },
    {},
    (kept) => {
      kept.lookedAt = Date.now() - 4 * 3600_000;
      kept.groups[3]?.finished.push({ task: "t", key: "MUSI-3", title: "Lyrics", at: Date.now() - 1000 });
    },
  );
});

test("its documents are written over the version that was read, and nothing typed is lost when another one is there", async ({ page }) => {
  await withFirstMateStage(page, "start", async ({ screen, kept }) => {
    await expect(screen.getByText("Tell me what you want, and I pass it to the right group.")).toBeVisible();
    await press(screen, "Documents");
    const documents = screen.getByRole("region", { name: "Documents" });
    await expect(documents.getByRole("article")).toContainText("Eight groups with 31 projects.");
    await documents.getByRole("button", { name: "Edit" }).click();
    const text = documents.getByRole("textbox", { name: "WORKSPACE.md" });
    await text.fill("# Mine");
    await text.press("Escape");
    await expect(documents).toHaveCount(0);
    await press(screen, "Documents");
    await expect(text).toHaveValue("# Mine");
    kept.documents["WORKSPACE.md"] = "# Theirs";
    await documents.getByRole("button", { name: "Save" }).click();
    await expect(documents.getByRole("alert")).toContainText("Not saved: WORKSPACE.md was changed while you wrote.");
    await expect(documents.getByLabel("The text there is now")).toHaveText("# Theirs");
    await aMoment(page);
    await documents.getByRole("button", { name: "Save mine over it" }).click();
    await expect(documents.getByRole("article")).toHaveText("Mine");
    expect(kept.documents["WORKSPACE.md"]).toBe("# Mine");

    await documents.getByRole("tab", { name: "CAPTAIN.md" }).click();
    await aMoment(page);
    await documents.getByRole("button", { name: "Write it" }).click();
    await documents.getByRole("textbox", { name: "CAPTAIN.md" }).fill("Short sentences.");
    await aMoment(page);
    await documents.getByRole("button", { name: "Save" }).click();
    await expect(documents.getByRole("article")).toHaveText("Short sentences.");
  });
});

const FOLDER = "Apps/pomade-crew/first-mate/files";
const lies = (name: string, size: number, minutes: number, more: Partial<FolderFile> = {}): FolderFile => ({ name, path: `${FOLDER}/${name}`, size, at: ago(minutes), of: [], ...more });
/** In both themes, for whoever looks at the pictures of a run. */
const shots = async ({ page, fake }: FirstMateStage, info: TestInfo, name: string): Promise<void> => {
  for (const theme of ["light", "dark"] as const) {
    fake.setTheme(theme);
    await aMoment(page);
    await page.screenshot({ path: info.outputPath(`${name}-${theme}.png`) });
  }
  fake.setTheme("light");
};

test("the files the Owner sent open in the Workspace project and in its tree, and are deleted after one question that says who needs them", async ({ page }, info) => {
  await withFirstMateStage(
    page,
    "day",
    async (stage) => {
      const { screen, fake, kept, tell } = stage;
      await press(screen, /^Files$/);
      const files = screen.getByRole("region", { name: "Files" });
      const rows = files.getByRole("listitem");
      await expect(rows).toHaveText([/^opening hours\.csv2 KB.*R-14Delete$/, /^shelf\.png1\.4 MB.*R-13, C-5Delete$/, /^from the other Mac\.txt340 bytes.*Delete$/, /^A very long name/]);
      expect(await screen.locator("html").evaluate((html) => html.scrollWidth <= html.clientWidth)).toBe(true);
      await shots(stage, info, "files");

      fake.writeFile(`${FOLDER}/opening hours.csv`, "Monday");
      await files.getByRole("button", { name: "opening hours.csv", exact: true }).click();
      const at = { path: `${FOLDER}/opening hours.csv`, projectId: "__workspace__" };
      await expect.poll(() => fake.openedTabs.at(-1)).toMatchObject(at);
      expect(fake.reveals).toEqual([at]);
      await stage.place.open({ screen: "workspace" });
      // Anywhere in its row.
      await rows.nth(1).click({ position: { x: 400, y: 20 } });
      await expect(files.getByRole("alert")).toContainText("shelf.png did not open: ");

      await aMoment(page);
      await files.getByRole("button", { name: "Delete: shelf.png" }).click();
      const question = files.getByRole("group", { name: "Delete shelf.png?" });
      await expect(question).toContainText("R-13 and C-5 still need it. Delete it for good?");
      await expect(files.getByRole("alert")).toHaveCount(0);
      await shots(stage, info, "files-asks");
      await page.setViewportSize({ width: 440, height: 820 });
      await shots(stage, info, "files-asks-narrow");
      expect(await screen.locator("html").evaluate((html) => html.scrollWidth <= html.clientWidth)).toBe(true);
      await page.setViewportSize({ width: 1288, height: 820 });
      await question.getByRole("button", { name: "Keep it" }).click();
      await expect(question).toHaveCount(0);
      expect(askedFor(stage, "deleteFile")).toEqual([]);

      await aMoment(page);
      await files.getByRole("button", { name: "Delete: from the other Mac.txt" }).click();
      await expect(files.getByRole("group", { name: "Delete from the other Mac.txt?" })).toHaveText("Delete it for good?Delete itKeep it");
      await files.getByRole("button", { name: "Delete it" }).click();
      await expect(rows).toHaveCount(3);
      expect(askedFor(stage, "deleteFile")).toEqual([{ name: "from the other Mac.txt" }]);
      kept.refuses = "shelf.png was not deleted: it is locked.";
      await aMoment(page);
      await files.getByRole("button", { name: "Delete: shelf.png" }).click();
      await aMoment(page);
      await files.getByRole("button", { name: "Delete it" }).click();
      await expect(files.getByRole("alert")).toHaveText("shelf.png was not deleted: it is locked.");

      kept.folder = [];
      await tell();
      await expect(files).toContainText("Files you send to the First Mate are kept here.");
      kept.folder = [lies("new.txt", 1, 0, { unsorted: true })];
      await tell();
      await aMoment(page);
      await files.getByRole("button", { name: "Delete: new.txt" }).click();
      await expect(files.getByRole("group")).toContainText("A message that waits still needs it.");
      await fieldOf(screen).press("Escape");
      await expect(files).toHaveCount(0);
      await press(screen, /^Files$/);
      await expect(rows).toHaveCount(1);
      kept.folder = [];
      await tell();
      await shots(stage, info, "files-empty");
    },
    {},
    (kept) => {
      kept.folder = [
        lies("opening hours.csv", 2100, 4, { of: [{ kind: "request", id: "r14", number: 14, isOpen: true }] }),
        lies("shelf.png", 1_480_000, 39, { of: [{ kind: "request", id: "r13", number: 13, isOpen: true }, { kind: "conversation", id: "c5", number: 5, isOpen: true }] }),
        lies("from the other Mac.txt", 340, 60 * 30),
        lies(`A very long name ${"that goes on and on ".repeat(6)}.pdf`, 9_800_000, 60 * 24 * 6, { of: [{ kind: "request", id: "r12", number: 12, isOpen: false }] }),
      ];
    },
  );
});

/** An update over two versions, with the words Crew told of them. */
const updated = (kept: FirstMateStage["kept"]): void => void (kept.update = { from: "0.2.1", to: "0.3.0", releases: RELEASES.filter(({ version }) => version === "0.3.0" || version === "0.2.2") });
const noSideScroll = async (screen: FrameLocator): Promise<void> => expect(await screen.locator("html").evaluate((html) => html.scrollWidth <= html.clientWidth)).toBe(true);

// T-072: the Owner wants one card about an update, on this screen, above the field.
test("an update of Crew has a card above the field; all it brought opens in the middle, and Got it there closes both", async ({ page }, info) => {
  await withFirstMateStage(
    page,
    "day",
    async (stage) => {
      const { screen } = stage;
      const card = screen.getByRole("group", { name: "Crew is updated to 0.3.0" });
      const list = screen.getByRole("region", { name: "Crew is updated to 0.3.0" });
      await expect(card).toContainText("from 0.2.1");
      await expect(card.getByRole("listitem")).toHaveText(["Team leads take big tasks", "First Mate, one for the whole workspace", "A cost limit for each task"]);
      await expect(avatarOf(screen)).toHaveAttribute("data-form", "smaller");
      await shots(stage, info, "update");

      await card.getByRole("button", { name: "All 14 changes" }).click();
      await expect(card).toHaveCount(0);
      await expect(list.getByRole("heading")).toHaveText(["Crew is updated to 0.3.0 from 0.2.1", "0.3.0", "0.2.2"]);
      await expect(list.getByRole("listitem")).toHaveCount(14);
      await shots(stage, info, "update-all");
      await list.getByText("Crew follows every theme of Pomade").scrollIntoViewIfNeeded();
      await expect(list.getByText("Crew follows every theme of Pomade")).toBeInViewport();
      await expect(list.getByRole("button", { name: "Got it" })).toBeInViewport();
      await page.setViewportSize({ width: 440, height: 820 });
      await noSideScroll(screen);
      await shots(stage, info, "update-all-narrow");

      await list.getByRole("button", { name: "Close" }).click();
      await expect(list).toHaveCount(0);
      await expect(card).toBeVisible();
      await noSideScroll(screen);
      await shots(stage, info, "update-narrow");
      await aMoment(page);
      await card.getByRole("button", { name: "All 14 changes" }).click();
      expect(askedFor(stage, "closeUpdate")).toEqual([]);
      await aMoment(page);
      await list.getByRole("button", { name: "Got it" }).click();
      await expect(list).toHaveCount(0);
      await expect(card).toHaveCount(0);
      await expect(fieldOf(screen)).toBeFocused();
      expect(askedFor(stage, "closeUpdate")).toHaveLength(1);
    },
    {},
    updated,
  );
});

// T-072: the update is told of with the First Mate off too, which it is at first.
test("the card about an update stands while the First Mate is off, stays when Got it was not saved, and goes in every window at once", async ({ page }, info) => {
  await withFirstMateStage(
    page,
    "day",
    async (stage) => {
      const { screen, kept, tell } = stage;
      const card = screen.getByRole("group", { name: "Crew is updated to 0.3.0" });
      const off = screen.getByText("The First Mate is off.");
      const [above, below] = [await card.boundingBox(), await off.boundingBox()];
      expect((above?.y ?? 0) + (above?.height ?? 0)).toBeLessThanOrEqual(below?.y ?? 0);
      await shots(stage, info, "update-off");
      kept.refuses = "This could not be saved, so the card stays.";
      await card.getByRole("button", { name: "Got it" }).click();
      await expect(screen.getByRole("alert")).toHaveText("This could not be saved, so the card stays.");
      await expect(card).toBeVisible();

      await aMoment(page);
      await card.getByRole("button", { name: "All 14 changes" }).click();
      const list = screen.getByRole("region", { name: "Crew is updated to 0.3.0" });
      await expect(list).toBeVisible();
      // Another window's Got it.
      delete kept.update;
      await tell();
      await expect(list).toHaveCount(0);
      await expect(card).toHaveCount(0);
      await expect(off).toBeVisible();
      await expect(avatarOf(screen)).toHaveAttribute("data-form", "big");
    },
    {},
    (kept) => {
      updated(kept);
      kept.on = false;
    },
  );
});

test("a request whose file is gone asks for it: added again it goes on to its group, or it goes without", async ({ page }, info) => {
  await withFirstMateStage(page, "day", async (stage) => {
    const { screen, sort, kept } = stage;
    const question = screen.getByRole("group", { name: "The First Mate asks" });
    const lacks = (gone: string[], why = `${gone.join(", ")} ${gone.length === 1 ? "is" : "are"} gone, so nothing went to Storefront yet.`) => ({ requests: [{ asks: { likely: ["store"], why, gone } }] });
    await write(stage, "Use these prices.");
    await sort(lacks(["prices.csv"]));
    await expect(question).toContainText("Add it again? prices.csv is gone, so nothing went to Storefront yet.");
    await expect(question.getByRole("button", { name: /group|Storefront/ })).toHaveCount(0);
    await shots(stage, info, "request-asks");
    await question.locator("input[type=file]").setInputFiles({ name: "empty.csv", mimeType: "text/csv", buffer: Buffer.alloc(0) });
    await expect(screen.getByRole("alert")).toContainText("empty.csv is empty");
    const chooser = page.waitForEvent("filechooser");
    await question.getByRole("button", { name: "Add it again" }).click();
    await (await chooser).setFiles({ name: "prices.csv", mimeType: "text/csv", buffer: Buffer.from("bread,3") });
    await expect(receipt(screen, "Use these prices.")).toContainText("prices.csv");
    await expect(receipt(screen, "Use these prices.")).toContainText("Storefront on its way");
    await expect(screen.getByRole("alert")).toHaveCount(0);
    expect(askedFor(stage, "addFiles")).toEqual([{ request: kept.requests[0]?.id, files: [{ id: expect.anything(), name: "prices.csv" }] }]);

    await write(stage, "And these.");
    await sort(lacks(["prices.csv", "shelf.png"]));
    await expect(question.getByRole("button", { name: "Add them again" })).toBeVisible();
    await aMoment(page);
    await question.getByRole("button", { name: "Send without them" }).click();
    await expect(receipt(screen, "And these.")).toContainText("Storefront on its way");
    expect(askedFor(stage, "pick")).toMatchObject([{ groupId: "store" }]);

    // With nothing else in it there is nothing to send without the file.
    await screen.locator("form input[type=file]").setInputFiles({ name: "prices.csv", mimeType: "text/csv", buffer: Buffer.from("bread,3") });
    await write(stage, "");
    await expect.poll(() => kept.sorting.length).toBe(1);
    delete kept.sorting[0]?.files;
    await sort(lacks(["prices.csv"], "prices.csv is gone, so nothing went to Storefront yet. Nothing else was in this request."));
    await expect(question.getByRole("button")).toHaveText(["Add it again", "Don’t send", "Request", "Conversation"]);
    await expect(question.getByRole("button", { name: "Conversation" })).toBeDisabled();
    await shots(stage, info, "request-asks-only-file");
  });
});

test("turned off it sleeps and takes no words, a request can still be called back, and Turn on wakes it", async ({ page }) => {
  await withFirstMateStage(page, "day", async (stage) => {
    const { screen, kept } = stage;
    await press(screen, "Settings");
    const settings = screen.getByRole("region", { name: "Settings" });
    await settings.getByRole("button", { name: "Model: Haiku" }).click();
    await screen.getByRole("menuitem", { name: /^Sonnet/ }).click();
    await expect(settings.getByRole("button", { name: "Model: Sonnet" })).toBeVisible();
    await expect.poll(() => kept.settings.model).toEqual({ model: "sonnet", effort: "medium" });
    await settings.getByRole("switch", { name: "First Mate" }).click();
    await expect(avatarOf(screen)).toHaveAccessibleName("First Mate, asleep");
    await expect(fieldOf(screen)).toBeDisabled();

    await press(screen, /^Requests/);
    await press(screen, /opening hours/);
    const request = screen.getByRole("region", { name: "Request R-14" });
    await expect(request.getByRole("button", { name: "Send elsewhere" })).toBeDisabled();
    await request.getByRole("button", { name: "Call back" }).click();
    await expect(request).toContainText("You called it back");
    await expect(fieldOf(screen)).toHaveValue("Put the opening hours of the holidays on the help pages.");

    await press(screen, "Turn on");
    await expect(avatarOf(screen)).toHaveAccessibleName("First Mate");
    await expect(fieldOf(screen)).toBeEnabled();
    expect(askedFor(stage, "setSettings")).toEqual([{ model: { model: "sonnet", effort: "medium" } }, { on: false }, { on: true }]);
  });
});

test("with the crew in Pomade's terminals it says what it needs instead of standing empty", async ({ page }) => {
  const inTerminals = (kept: FirstMateStage["kept"]): void => void (kept.inTerminals = true);
  await withFirstMateStage(
    page,
    "empty",
    async ({ screen }) => {
      await expect(screen.getByRole("heading", { name: "The First Mate needs a crew in its own sessions" })).toBeVisible();
      await expect(fieldOf(screen)).toHaveCount(0);
    },
    {},
    inTerminals,
  );
});
