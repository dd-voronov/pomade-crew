import type { Card } from "pomade-kit/cards";
import { describe, expect, it } from "vitest";

import { afterMergeStrip } from "./afterMerge";
import { BRIDGE_HASH, BRIDGE_SCRIPT } from "./bridge";
import { bodyPolicy, FORBIDDEN_SANDBOX_TOKENS, FRAME_SANDBOX } from "./containment";
import { bodyDocument, withPictures } from "./document";
import { ENGINE_PARTS } from "./engineParts";
import { planCard } from "../../../cards/planCard.fixture";
import { hasCritique, withPlanWords } from "./planWords";
import { PAGE_SCRIPT, PAGE_SCRIPT_HASH } from "./pageScript";
import { BODY_STYLE } from "./style";

const made = (parts: Partial<Parameters<typeof bodyDocument>[0]> = {}): string => bodyDocument({ body: "<p>Flour</p>", strip: { lead: "", trail: "" }, locked: true, ...parts });

describe("the containment of a card's body", () => {
  it("gives the frame scripts and nothing else", () => {
    expect(FRAME_SANDBOX).toBe("allow-scripts");
    expect(FORBIDDEN_SANDBOX_TOKENS.filter((token) => FRAME_SANDBOX.split(" ").includes(token))).toEqual([]);
  });

  it("lets the bridge run and pictures carry their own bytes, and loads nothing", () => {
    expect(bodyPolicy("sha256-x")).toBe("default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'sha256-x'");
    // The policy stands before anything it governs, and the author's markup comes after the bridge.
    const document = made({ body: "<script>steal()</script>" });
    const order = [`content="${bodyPolicy(BRIDGE_HASH)}"`, "<style>", BRIDGE_SCRIPT, "steal()"].map((part) => document.indexOf(part));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(0);
  });

  it("lets the kit's page script run in an open card, by its hash and before the bridge", () => {
    expect(bodyPolicy("sha256-x", "sha256-y")).toMatch(/; script-src 'sha256-x' 'sha256-y'$/);
    const document = made({ locked: false, body: "<script>steal()</script>" });
    const order = [`content="${bodyPolicy(PAGE_SCRIPT_HASH, BRIDGE_HASH)}"`, PAGE_SCRIPT, BRIDGE_SCRIPT, "steal()"].map((part) => document.indexOf(part));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(0);
    expect(made()).not.toContain(PAGE_SCRIPT);
  });
});

describe("the document of a card's body", () => {
  it("escapes the saved answers it carries", () => {
    expect(made({ picks: [{ name: 'a"><b>', values: ["x"], changed: false }] })).toContain('data-crew-picks="[{&quot;name&quot;:&quot;a\\&quot;&gt;&lt;b&gt;&quot;');
  });

  it("carries the theme escaped, for the bridge to put on", () => {
    const theme = { base: "dark", tokens: { "--bg": `red"><script>steal()</script>` } } as const;
    const document = made({ theme });
    expect(document).toContain(`data-theme="dark" data-crew-theme="{&quot;base&quot;:&quot;dark&quot;,&quot;tokens&quot;:{&quot;--bg&quot;:&quot;red\\&quot;&gt;&lt;script&gt;steal()&lt;/script&gt;&quot;}}"`);
    expect(document).not.toContain("<script>steal()");
  });

  it("draws a body without a tag as paragraphs", () => {
    expect(made({ body: "One bag < two\nleft\n\nBuy?" })).toContain("<p>One bag &lt; two<br>left</p><p>Buy?</p>");
  });

  it("puts a kept picture's bytes where its file is named, and leaves the others", () => {
    const pictures = { "crew-picture:a.png": "data:image/png;base64,AA" };
    const drawn = 'src="data:image/png;base64,AA" data-crew-picture="crew-picture:a.png"';
    expect(withPictures(`<img alt="Shelf" src="crew-picture:a.png"><img src='crew-picture:a.png'><img src=crew-picture:a.png><img src="crew-picture:b.png">`, pictures)).toBe(
      `<img alt="Shelf" ${drawn}><img ${drawn}><img ${drawn}><img src="crew-picture:b.png">`,
    );
  });
});

describe("the strip of what follows a merge", () => {
  const step = { title: "Place one test order", target: "the live shop", consequence: "Only a real payment shows it.", whyOnlyYou: "It takes your card" } as NonNullable<Card["requiredActions"]>[number];
  const merge: Card["actions"] = [{ id: "merge", label: "Merge", effect: { kind: "merge", after: "close" } }];

  it("ends a merge card with the user's steps, then the crew's", () => {
    const { lead, trail } = afterMergeStrip({ body: "", actions: merge, requiredActions: [step], afterMerge: [{ title: "Export <all>", waitsFor: ["A-1", "A-2"] }] });
    expect(lead).toBe("");
    expect(trail).toContain("After merging, you need to…");
    expect(trail).toContain("<span>Place one test order · the live shop</span><p>Only a real payment shows it.</p><p>Why only you: It takes your card</p>");
    expect(trail).toContain("<span>Export &lt;all&gt;</span><p>Starts once A-1 and A-2 merge too</p><p>A crewmate does this in a working copy</p>");
  });

  it("leads a card that merges nothing, and is not there without steps", () => {
    expect(afterMergeStrip({ body: "", actions: [], requiredActions: [step] }).lead).toContain("Steps only you can do");
    expect(afterMergeStrip({ body: "", actions: merge, requiredActions: [] })).toEqual({ lead: "", trail: "" });
    // An engine draws a plan's steps in its body.
    expect(afterMergeStrip({ body: planCard().body, actions: [], requiredActions: [step] })).toEqual({ lead: "", trail: "" });
  });
});

describe("a plan of an engine's", () => {
  it("has short words on its ticks and its note, each tick named by its part for a screen reader", () => {
    const drawn = withPlanWords(planCard().body);
    expect(drawn.match(/Careful review<span class="crew-unseen"> of part \d<\/span>/g)).toHaveLength(4);
    expect(drawn).toContain("A bar shows the order, not how long it takes</p>");
    expect(drawn).not.toMatch(/Build part|Every bar/);
    expect(drawn).toContain("Starts after part 1 merges");
  });

  it("has the line on its critique before the chart", () => {
    const drawn = withPlanWords(planCard("done").body);
    expect(drawn.split("Worth raising: 2.")).toHaveLength(2);
    expect(drawn.indexOf("Worth raising: 2.")).toBeLessThan(drawn.indexOf("When each part and step starts"));
    expect(withPlanWords("<p>No plan</p>")).toBe("<p>No plan</p>");
    expect([planCard("done"), planCard()].map(({ body }) => hasCritique(body))).toEqual([true, false]);
  });

  it("keeps a run of words whose fact it does not know", () => {
    expect(withPlanWords('<p data-inf-said="{&quot;m&quot;:&quot;other&quot;}">Its own</p><p data-inf-said="no">Mine</p>')).toContain('">Its own</p>');
    expect(withPlanWords('<span data-inf-said="{&quot;m&quot;:&quot;planPartCareful&quot;,&quot;a&quot;:{&quot;part&quot;:&quot;&lt;b&gt;&quot;}}">x</span>')).toBe('<span>Careful review<span class="crew-unseen"> of part &lt;b&gt;</span></span>');
  });
});

it("dresses the parts of a card an engine draws by itself", () => {
  const drawn = "inf-facts inf-fact inf-foot-line inf-check-name inf-merge-closes inf-followup inf-plan-parts inf-plan-steps inf-gantt-rows inf-call-line inf-ask inf-asks-buttons inf-quote-k";
  expect(drawn.split(" ").filter((name) => !new RegExp(`\\.${name}[ .,:>{]`).test(BODY_STYLE))).toEqual([]);
  // A name of Infinitary's that no token stands for would leave the part without its colour. The kit's own names:
  const kit = ["--accent", "--badge-fg", "--danger", "--danger-text", "--font-mono", "--fw-semibold", "--ok", "--space-1", "--space-2", "--space-3", "--space-4", "--space-5", "--warning-text"];
  const defined = new Set([...kit, ...[...BODY_STYLE.matchAll(/(--[a-z\d-]+):/g)].map(([, name]) => name)]);
  expect([...ENGINE_PARTS.matchAll(/var\((--[a-z\d-]+)/g)].map(([, name = ""]) => name).filter((name) => !defined.has(name))).toEqual([]);
});
