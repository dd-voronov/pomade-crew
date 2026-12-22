---
doc: docs/process/side-by-side.md
audience: the Owner, engineers, product
holds: every upstream file the manifest names, with its place in Crew or the reason it has none
kind: reference
---

# Side by side: every upstream file and its place in Crew

Each row is a file of Infinitary at the pinned commit that holds, or was checked for, text an agent reads. A ported file names its place in Crew; any other names why it has none. [The inventory](inventory.md) counts them. The page is generated from the code by `npm run process:pages`, and a unit test fails when it differs from what the code builds: never edit it by hand.

## Prompts and briefs (74)

### Ported (39)

| Infinitary | Crew |
|---|---|
| `src/core/axi/appToolRegistry.ts` | `src/process/ported/core/axi/appToolRegistry.ts` |
| `src/core/axi/appToolSwitch.ts` | `src/process/ported/core/axi/appToolSwitch.ts` |
| `src/core/axi/appToolWords.ts` | `src/process/ported/core/axi/appToolWords.ts` |
| `src/core/axi/seatRegistry.ts` | `src/process/ported/core/axi/seatRegistry.ts` |
| `src/core/decisions/eventScreen.ts` | `src/process/ported/core/decisions/eventScreen.ts` |
| `src/core/decisions/mergeQuestion.ts` | `src/process/ported/core/decisions/mergeQuestion.ts` |
| `src/core/decisions/tagQuestion.ts` | `src/process/ported/core/decisions/tagQuestion.ts` |
| `src/core/forge/contributions.ts` | `src/process/ported/core/forge/contributions.ts` |
| `src/core/integrations/index.ts` | `src/process/ported/core/integrations/index.ts` |
| `src/core/knowledge/context.ts` | `src/process/ported/core/knowledge/context.ts` |
| `src/core/orchestrator/automaticChoice.ts` | `src/process/ported/core/orchestrator/automaticChoice.ts` |
| `src/core/orchestrator/briefLines.ts` | `src/process/ported/core/orchestrator/briefLines.ts` |
| `src/core/orchestrator/contextDelivery.ts` | `src/process/ported/core/orchestrator/contextDelivery.ts` |
| `src/core/orchestrator/reviewBrief.ts` | `src/process/ported/core/orchestrator/reviewBrief.ts` |
| `src/core/orchestrator/sideEffectBrief.ts` | `src/process/ported/core/orchestrator/sideEffectBrief.ts` |
| `src/core/orchestrator/taskInto.ts` | `src/process/ported/core/orchestrator/taskInto.ts` |
| `src/core/personal/sequencesSkill.ts` | `src/process/ported/core/personal/sequencesSkill.ts` |
| `src/core/pi/piResources.ts` | `src/process/ported/core/pi/piResources.ts` |
| `src/core/placed/computerChoice.ts` | `src/process/ported/core/placed/computerChoice.ts` |
| `src/core/placed/hoursEnd.ts` | `src/process/ported/core/placed/hoursEnd.ts` |
| `src/core/prompts/captainLanguage.ts` | `src/process/ported/core/prompts/captainLanguage.ts` |
| `src/core/prompts/cardContract.ts` | `src/process/ported/core/prompts/cardContract.ts` |
| `src/core/prompts/firstmateGuides.ts` | `src/process/ported/core/prompts/firstmateGuides.ts` |
| `src/core/prompts/firstmateSummary.ts` | `src/process/ported/core/prompts/firstmateSummary.ts` |
| `src/core/prompts/fleetWork.ts` | `src/process/ported/core/prompts/fleetWork.ts` |
| `src/core/prompts/publicWriting.ts` | `src/process/ported/core/prompts/publicWriting.ts` |
| `src/core/prompts/validationResources.ts` | `src/process/ported/core/prompts/validationResources.ts` |
| `src/core/routing/decisionKindClassifier.ts` | `src/process/ported/core/routing/decisionKindClassifier.ts` |
| `src/core/runbooks/fallback.generated.ts` | `src/process/ported/core/runbooks/fallback.generated.ts` |
| `src/core/storage/sessionReader.ts` | `src/process/ported/core/storage/sessionReader.ts` |
| `src/shared/cardHeadings.ts` | `src/process/ported/shared/cardHeadings.ts` |
| `src/shared/cards.ts` | `src/process/ported/shared/cards.ts` |
| `src/shared/crewSpeed.ts` | `src/process/ported/shared/crewSpeed.ts` |
| `src/shared/decisionCards.ts` | `src/process/ported/shared/decisionCards.ts` |
| `src/shared/leftoverPrograms.ts` | `src/process/ported/shared/leftoverPrograms.ts` |
| `src/shared/personal/manifest.ts` | `src/process/ported/shared/personal/manifest.ts` |
| `src/shared/providers.ts` | `src/process/ported/shared/providers.ts` |
| `src/shared/risk.ts` | `src/process/ported/shared/risk.ts` |
| `src/shared/sql.ts` | `src/process/ported/shared/sql.ts` |

### Waiting (2)

| Infinitary | Why |
|---|---|
| `src/core/orchestrator/crewBrief.ts` | Held at `src/process/ported/core/orchestrator/crewBrief.ts`. CrewBrief is the class that assembles a crewmate's brief from the task record, the graph, the cards and the computers: mechanism. The words it writes inline come through the lifted words; the parts it assembles are ported where they are declared (intentBrief, reviewBrief, sideEffectBrief, taskInto, automaticChoice, knowledge/context, forge/contributions, startDirection, crewStartedWords, handedPictures). One text cannot be lifted without porting mechanism: the line for an attached text file (upstream line 256) awaits the file's hand-over inside its template. The errors a start throws (that a source computer is gone, that work is not home yet, that the work computer needs an update) are not words of a brief and are left with the refusals of other tools (S-008). |
| `src/core/orchestrator/firstmateContext.ts` | Held at `src/process/ported/core/orchestrator/firstmateContext.ts`. FirstmateContext is the class that builds the context block of each of the first mate's turns from the app's stores: mechanism, which Crew has in src/backend/mates. The words for what Crew has come through the lifted words. The rest names what Crew does not have: other computers (COMPUTERS_RULE and CARD_FILES_RULE are served only while another computer runs work, SSH_REACH_RULE only while one of those was added by its SSH address, so nothing is lost on one computer), the captain's window and phone, the project filter, open messages, schedules, integrations, panels, model buckets, automatic answers, saved knowledge and the app's own source; and the line on a card's thread, which waits for the captain's comments on a card. FOLD_RECOVERY waits for the step that carries a conversation over a fold. |

### Not ported (33)

| Infinitary | Why |
|---|---|
| `src/core/antigravity/antigravityInstructions.ts` | The Windows shell note and the instructions wrapper are for the Antigravity provider only, which no step brings to Crew. |
| `src/core/antigravity/toolBudget.ts` | The lead sentence of the Antigravity field guide wraps the run-time tool schemas, for the Antigravity provider only. |
| `src/core/codex/autoSavedResets.ts` | The question about saved Codex limit resets belongs to a Codex feature Crew does not have. |
| `src/core/decisions/actionReview.ts` | The question to the reviewer of an action a crewmate wants to take waits for the action gate's review, which Crew does not have; the module also runs mechanism to cut the facts it serves. |
| `src/core/decisions/cardReader.ts` | The questions that read one card for its owner are mixed with the code that turns a card's HTML into text, and Crew has no card reader screen. |
| `src/core/decisions/correctionQuestion.ts` | The question whether the captain's latest reply corrects the first mate belongs to the correction case, which Crew does not have; the module also holds the facts' budget code. A cut of the question alone would be a plain port when that feature comes. |
| `src/core/decisions/decisionCheck.ts` | A probe whether a model answers questions at all ("a color or an animal"), not guidance an agent acts on. |
| `src/core/decisions/decisionModel.ts` | The wrapper every question to a decision model is served in (the options, the one-word answer, the reasoned variant, the reply to several questions at once) is written inside the code that frames a question from its options at run time: mechanism around words, which a later step ports with the decision models' runner. |
| `src/core/integrations/insideJob.ts` | The question whether an integration request is inside the task's job waits for integrations, which Crew does not have; the module reads them at run time. |
| `src/core/knowledge/knowledgeService.ts` | The captain's saved knowledge and its store: mechanism. Crew holds the types the ported text reads in a stand-in under src/process/local/ at the mirrored path. |
| `src/core/orchestrator/promptContext.ts` | The lines that frame a lane's pending answers, a review's current head and the backlog steer are written inside the code that assembles a turn's context: mechanism around words, with own agent sessions (plan step 8). |
| `src/core/orchestrator/reviewerChoice.ts` | The questions that pick a reviewer's model are worded from the run-time list of model slots and standing directions: mechanism around words, with model choice (plan step 6). |
| `src/core/pi/cardLint.ts` | The card's checks and the refusals they produce belong to pomade-kit (E-007). |
| `src/core/placed/awakeChoice.ts` | The questions whether to keep a computer awake are worded from computer names and power state, and Crew runs work on one computer. |
| `src/core/program/programAsk.ts` | The instruction a program's question to a model is served in waits for the program runner, which Crew does not have. |
| `src/core/prompts/contractVersion.ts` | The orchestrator contract's version, counted at run time from a folder of revision files: mechanism. Crew's stand-in holds the version that count gives at the pinned commit. |
| `src/core/routing/kindClassifier.ts` | Crew holds it only as a stand-in (src/process/local/core/routing/kindClassifier.ts): the kind question reads the type of the work it classifies; the rest is the seam's mechanism. |
| `src/core/runbooks/runbooks.ts` | The lead of the first mate's index of runbook guides, and each entry of it, are written around the run-time list of runbooks inside the runbook loader: mechanism around words. |
| `src/core/selfSource/resolve.ts` | The block that tells a crewmate where the app's own source is, appended to its prompt, waits for the app's self-source feature; its facts are run-time JSON. |
| `src/core/session/personalResources.ts` | The rules on which of the captain's own instructions win, and the wrappers of the captain's instructions and plugins, wait for personal instructions and plugins, which Crew does not have; they are mixed with the loading code. |
| `src/core/storage/taskRecords.ts` | The store of the app's tasks: mechanism. Crew holds the types the ported text reads in a stand-in under src/process/local/ at the mirrored path. |
| `src/shared/antigravity.ts` | Crew holds it only as a stand-in (src/process/local/shared/antigravity.ts): the provider catalog reads its provider id and the sign-in warning a person reads in the window, neither of them text an agent reads. |
| `src/shared/approvalMode.ts` | The crew approval mode's zod schema and the rules that pick it from an administrator's policy: mechanism. Its words to a crewmate are crewApprovalNote's, in the ported crewmate prompt. Crew holds the types the ported text reads in a stand-in under src/process/local/ at the mirrored path. |
| `src/shared/changeFileStat.ts` | Crew holds it only as a stand-in (src/process/local/shared/changeFileStat.ts): the merge question reads the type of a changed file's stat. |
| `src/shared/decisions.ts` | Crew holds it only as a stand-in (src/process/local/shared/decisions.ts): the ported questions read its question and state types. The rest is the decision models' catalog, settings and consent words for the window, none of it text a decision model or an agent reads. |
| `src/shared/knowledge.ts` | Crew holds it only as a stand-in (src/process/local/shared/knowledge.ts): the merge question and the words that serve standing directions read the type of a direction's row. |
| `src/shared/liveValidation.ts` | The live-validation record's schema and checks: mechanism. A reviewer's brief serves the record as JSON. Crew holds the types the ported text reads in a stand-in under src/process/local/ at the mirrored path. |
| `src/shared/personal/contracts.ts` | Crew holds it only as a stand-in (src/process/local/contracts.ts): the ported SQL view names read its view-name type. The rest is the personal workspace's contracts with the app: mechanism, with no text an agent reads. |
| `src/shared/provenance.ts` | The schemas of a change's provenance and review hand-offs: mechanism. Crew holds the types the ported text reads in a stand-in under src/process/local/ at the mirrored path. |
| `src/shared/requiredActions.ts` | Within the crewmate's text, only a reviewer's brief names a required action, as the JSON it serves; the steps' schema and words belong to the card (pomade-kit, E-007) and the first mate's guides. Crew holds the types the ported text reads in a stand-in under src/process/local/ at the mirrored path. |
| `src/shared/rigor.ts` | Rigor's schema, the evidence headings a report is checked for and the review record's rules: mechanism within the crewmate's text, which reads only the rigor and verdict types. Crew holds the types the ported text reads in a stand-in under src/process/local/ at the mirrored path. |
| `src/shared/taskPolicies.ts` | How a task's delivery, autonomy and rigor are worked out from its project and its own edits: mechanism. Crew holds the types the ported text reads in a stand-in under src/process/local/ at the mirrored path. |
| `src/shared/work.ts` | The schemas of the work a home sends a computer that runs work: mechanism. Crew holds the types the ported text reads in a stand-in under src/process/local/ at the mirrored path. |

## Runbooks (123)

### Ported (65)

| Infinitary | Crew |
|---|---|
| `resources/runbooks/architecture/crew.md` | `resources/process/runbooks/architecture/crew.md` |
| `resources/runbooks/architecture/guide.md` | `resources/process/runbooks/architecture/guide.md` |
| `resources/runbooks/architecture/runbook.json` | `resources/process/runbooks/architecture/runbook.json` |
| `resources/runbooks/architecture/skills/advanced-architecture/parts/map-page.html` | `resources/process/runbooks/architecture/skills/advanced-architecture/parts/map-page.html` |
| `resources/runbooks/architecture/skills/advanced-architecture/parts/map.html` | `resources/process/runbooks/architecture/skills/advanced-architecture/parts/map.html` |
| `resources/runbooks/architecture/skills/advanced-architecture/parts/map.schema.json` | `resources/process/runbooks/architecture/skills/advanced-architecture/parts/map.schema.json` |
| `resources/runbooks/architecture/skills/advanced-architecture/SKILL.md` | `resources/process/runbooks/architecture/skills/advanced-architecture/SKILL.md` |
| `resources/runbooks/batches/careful.md` | `resources/process/runbooks/batches/careful.md` |
| `resources/runbooks/batches/review.md` | `resources/process/runbooks/batches/review.md` |
| `resources/runbooks/batches/runbook.json` | `resources/process/runbooks/batches/runbook.json` |
| `resources/runbooks/batches/skills/batch-repair/SKILL.md` | `resources/process/runbooks/batches/skills/batch-repair/SKILL.md` |
| `resources/runbooks/care/careful.json` | `resources/process/runbooks/care/careful.json` |
| `resources/runbooks/care/default.json` | `resources/process/runbooks/care/default.json` |
| `resources/runbooks/care/guide.md` | `resources/process/runbooks/care/guide.md` |
| `resources/runbooks/care/quick.json` | `resources/process/runbooks/care/quick.json` |
| `resources/runbooks/care/radar.md` | `resources/process/runbooks/care/radar.md` |
| `resources/runbooks/care/review.md` | `resources/process/runbooks/care/review.md` |
| `resources/runbooks/care/runbook.json` | `resources/process/runbooks/care/runbook.json` |
| `resources/runbooks/care/skills/careful-change/SKILL.md` | `resources/process/runbooks/care/skills/careful-change/SKILL.md` |
| `resources/runbooks/care/skills/careful-change/validation-shape.json` | `resources/process/runbooks/care/skills/careful-change/validation-shape.json` |
| `resources/runbooks/casual-projects/guide.md` | `resources/process/runbooks/casual-projects/guide.md` |
| `resources/runbooks/casual-projects/runbook.json` | `resources/process/runbooks/casual-projects/runbook.json` |
| `resources/runbooks/delivery/crew.md` | `resources/process/runbooks/delivery/crew.md` |
| `resources/runbooks/delivery/runbook.json` | `resources/process/runbooks/delivery/runbook.json` |
| `resources/runbooks/formal-verification/crew.md` | `resources/process/runbooks/formal-verification/crew.md` |
| `resources/runbooks/formal-verification/guide.md` | `resources/process/runbooks/formal-verification/guide.md` |
| `resources/runbooks/formal-verification/messages/en.json` | `resources/process/runbooks/formal-verification/messages/en.json` |
| `resources/runbooks/formal-verification/review.md` | `resources/process/runbooks/formal-verification/review.md` |
| `resources/runbooks/formal-verification/runbook.json` | `resources/process/runbooks/formal-verification/runbook.json` |
| `resources/runbooks/formal-verification/sections/count.txt` | `resources/process/runbooks/formal-verification/sections/count.txt` |
| `resources/runbooks/formal-verification/sections/covered.txt` | `resources/process/runbooks/formal-verification/sections/covered.txt` |
| `resources/runbooks/formal-verification/sections/found.txt` | `resources/process/runbooks/formal-verification/sections/found.txt` |
| `resources/runbooks/formal-verification/sections/label.txt` | `resources/process/runbooks/formal-verification/sections/label.txt` |
| `resources/runbooks/formal-verification/sections/none.card.html` | `resources/process/runbooks/formal-verification/sections/none.card.html` |
| `resources/runbooks/formal-verification/sections/none.pull-request.md` | `resources/process/runbooks/formal-verification/sections/none.pull-request.md` |
| `resources/runbooks/formal-verification/sections/none.schema.json` | `resources/process/runbooks/formal-verification/sections/none.schema.json` |
| `resources/runbooks/formal-verification/sections/rules.card.html` | `resources/process/runbooks/formal-verification/sections/rules.card.html` |
| `resources/runbooks/formal-verification/sections/rules.foot.txt` | `resources/process/runbooks/formal-verification/sections/rules.foot.txt` |
| `resources/runbooks/formal-verification/sections/rules.pull-request.md` | `resources/process/runbooks/formal-verification/sections/rules.pull-request.md` |
| `resources/runbooks/formal-verification/sections/rules.schema.json` | `resources/process/runbooks/formal-verification/sections/rules.schema.json` |
| `resources/runbooks/formal-verification/sections/strength.txt` | `resources/process/runbooks/formal-verification/sections/strength.txt` |
| `resources/runbooks/formal-verification/skills/formal-verification/models.md` | `resources/process/runbooks/formal-verification/skills/formal-verification/models.md` |
| `resources/runbooks/formal-verification/skills/formal-verification/proofs.md` | `resources/process/runbooks/formal-verification/skills/formal-verification/proofs.md` |
| `resources/runbooks/formal-verification/skills/formal-verification/property-tests.md` | `resources/process/runbooks/formal-verification/skills/formal-verification/property-tests.md` |
| `resources/runbooks/formal-verification/skills/formal-verification/SKILL.md` | `resources/process/runbooks/formal-verification/skills/formal-verification/SKILL.md` |
| `resources/runbooks/heartbeat/guide.md` | `resources/process/runbooks/heartbeat/guide.md` |
| `resources/runbooks/heartbeat/runbook.json` | `resources/process/runbooks/heartbeat/runbook.json` |
| `resources/runbooks/naming/guide.md` | `resources/process/runbooks/naming/guide.md` |
| `resources/runbooks/naming/runbook.json` | `resources/process/runbooks/naming/runbook.json` |
| `resources/runbooks/outside-work-items/crew.md` | `resources/process/runbooks/outside-work-items/crew.md` |
| `resources/runbooks/outside-work-items/guide.md` | `resources/process/runbooks/outside-work-items/guide.md` |
| `resources/runbooks/outside-work-items/messages/en.json` | `resources/process/runbooks/outside-work-items/messages/en.json` |
| `resources/runbooks/outside-work-items/offers/plan.brief.md` | `resources/process/runbooks/outside-work-items/offers/plan.brief.md` |
| `resources/runbooks/outside-work-items/offers/reproduce.brief.md` | `resources/process/runbooks/outside-work-items/offers/reproduce.brief.md` |
| `resources/runbooks/outside-work-items/offers/reproduce.result.json` | `resources/process/runbooks/outside-work-items/offers/reproduce.result.json` |
| `resources/runbooks/outside-work-items/reader.md` | `resources/process/runbooks/outside-work-items/reader.md` |
| `resources/runbooks/outside-work-items/runbook.json` | `resources/process/runbooks/outside-work-items/runbook.json` |
| `resources/runbooks/pull-comments/crew.md` | `resources/process/runbooks/pull-comments/crew.md` |
| `resources/runbooks/pull-comments/guide.md` | `resources/process/runbooks/pull-comments/guide.md` |
| `resources/runbooks/pull-comments/runbook.json` | `resources/process/runbooks/pull-comments/runbook.json` |
| `resources/runbooks/sequences/guide.md` | `resources/process/runbooks/sequences/guide.md` |
| `resources/runbooks/sequences/runbook.json` | `resources/process/runbooks/sequences/runbook.json` |
| `resources/runbooks/testing/crew.md` | `resources/process/runbooks/testing/crew.md` |
| `resources/runbooks/testing/review.md` | `resources/process/runbooks/testing/review.md` |
| `resources/runbooks/testing/runbook.json` | `resources/process/runbooks/testing/runbook.json` |

### Waiting (10)

| Infinitary | Why |
|---|---|
| `resources/runbooks/lessons/guide.md` | Held at `resources/process/runbooks/lessons/guide.md`. The lesson card parts: Crew's card does not draw lesson parts yet. |
| `resources/runbooks/lessons/runbook.json` | Held at `resources/process/runbooks/lessons/runbook.json`. The lesson card parts: Crew's card does not draw lesson parts yet. |
| `resources/runbooks/lessons/skills/lessons/parts/board.html` | Held at `resources/process/runbooks/lessons/skills/lessons/parts/board.html`. The lesson card parts: Crew's card does not draw lesson parts yet. |
| `resources/runbooks/lessons/skills/lessons/parts/finish.html` | Held at `resources/process/runbooks/lessons/skills/lessons/parts/finish.html`. The lesson card parts: Crew's card does not draw lesson parts yet. |
| `resources/runbooks/lessons/skills/lessons/parts/progress.html` | Held at `resources/process/runbooks/lessons/skills/lessons/parts/progress.html`. The lesson card parts: Crew's card does not draw lesson parts yet. |
| `resources/runbooks/lessons/skills/lessons/parts/quiz.html` | Held at `resources/process/runbooks/lessons/skills/lessons/parts/quiz.html`. The lesson card parts: Crew's card does not draw lesson parts yet. |
| `resources/runbooks/lessons/skills/lessons/SKILL.md` | Held at `resources/process/runbooks/lessons/skills/lessons/SKILL.md`. The lesson card parts: Crew's card does not draw lesson parts yet. |
| `resources/runbooks/programs/guide.md` | Held at `resources/process/runbooks/programs/guide.md`. The program runner: the machinery that starts and watches a program does not exist in Crew yet. |
| `resources/runbooks/programs/runbook.json` | Held at `resources/process/runbooks/programs/runbook.json`. The program runner: the machinery that starts and watches a program does not exist in Crew yet. |
| `resources/runbooks/programs/skills/programs/SKILL.md` | Held at `resources/process/runbooks/programs/skills/programs/SKILL.md`. The program runner: the machinery that starts and watches a program does not exist in Crew yet. |

### Not ported (48)

| Infinitary | Why |
|---|---|
| `resources/runbooks/batches/panel/cards/details.tsx` | Panel code is the app's own drawing, not a text an agent reads; Crew draws its own panels. |
| `resources/runbooks/batches/panel/manifest.json` | Panel code is the app's own drawing, not a text an agent reads; Crew draws its own panels. |
| `resources/runbooks/batches/panel/panel.css` | Panel code is the app's own drawing, not a text an agent reads; Crew draws its own panels. |
| `resources/runbooks/batches/panel/panel.tsx` | Panel code is the app's own drawing, not a text an agent reads; Crew draws its own panels. |
| `resources/runbooks/batches/panel/words.ts` | Panel code is the app's own drawing, not a text an agent reads; Crew draws its own panels. |
| `resources/runbooks/bring-secrets/runbook.json` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/bring-secrets/skills/bring-secrets/automic-vault.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/bring-secrets/skills/bring-secrets/dotenv.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/bring-secrets/skills/bring-secrets/keychain.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/bring-secrets/skills/bring-secrets/SKILL.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/computer-cleanup/guide.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/computer-cleanup/runbook.json` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/computer-cleanup/skills/computer-cleanup/SKILL.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/computer-cleanup/skills/disk-cleanup/SKILL.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/feedback/guide.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/feedback/runbook.json` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/feedback/skills/feedback-report/SKILL.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/formal-verification/messages/ar.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/formal-verification/messages/de.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/formal-verification/messages/es.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/formal-verification/messages/fr.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/formal-verification/messages/ja.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/formal-verification/messages/ko.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/formal-verification/messages/pl.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/formal-verification/messages/pt-BR.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/formal-verification/messages/ru.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/formal-verification/messages/vi.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/formal-verification/messages/zh-Hans.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/formal-verification/messages/zh-Hant.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/from-firstmate/guide.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/from-firstmate/runbook.json` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/from-firstmate/skills/from-firstmate/home.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/from-firstmate/skills/from-firstmate/inventory.schema.json` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/from-firstmate/skills/from-firstmate/live-work.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/from-firstmate/skills/from-firstmate/mapping.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/from-firstmate/skills/from-firstmate/SKILL.md` | A runbook Crew does not port; the catalog keeps its name and description only. |
| `resources/runbooks/outside-work-items/messages/ar.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/outside-work-items/messages/de.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/outside-work-items/messages/es.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/outside-work-items/messages/fr.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/outside-work-items/messages/ja.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/outside-work-items/messages/ko.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/outside-work-items/messages/pl.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/outside-work-items/messages/pt-BR.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/outside-work-items/messages/ru.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/outside-work-items/messages/vi.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/outside-work-items/messages/zh-Hans.json` | A non-English message file; Crew ports the English messages only. |
| `resources/runbooks/outside-work-items/messages/zh-Hant.json` | A non-English message file; Crew ports the English messages only. |

## Tools (65)

### Ported (57)

| Infinitary | Crew |
|---|---|
| `src/core/axi/appToolAnswers.ts` | `src/process/ported/core/axi/appToolAnswers.ts` |
| `src/core/axi/appToolCommands.ts` | `src/process/ported/core/axi/appToolCommands.ts` |
| `src/core/axi/cli.ts` | `src/process/ported/core/axi/cli.ts` |
| `src/core/axi/names.ts` | `src/process/ported/core/axi/names.ts` |
| `src/core/axi/seatCommands.ts` | `src/process/ported/core/axi/seatCommands.ts` |
| `src/core/browser/commandWords.ts` | `src/process/ported/core/browser/commandWords.ts` |
| `src/core/image/pictureFiles.ts` | `src/process/ported/core/image/pictureFiles.ts` |
| `src/core/knowledge/knowledgeTools.ts` | `src/process/ported/core/knowledge/knowledgeTools.ts` |
| `src/core/pi/appTools.ts` | `src/process/ported/core/pi/appTools.ts` |
| `src/core/pi/bashTool.ts` | `src/process/ported/core/pi/bashTool.ts` |
| `src/core/pi/bashWords.ts` | `src/process/ported/core/pi/bashWords.ts` |
| `src/core/pi/callTool.ts` | `src/process/ported/core/pi/callTool.ts` |
| `src/core/pi/cardBodyFile.ts` | `src/process/ported/core/pi/cardBodyFile.ts` |
| `src/core/pi/cardTool.ts` | `src/process/ported/core/pi/cardTool.ts` |
| `src/core/pi/codexImage.ts` | `src/process/ported/core/pi/codexImage.ts` |
| `src/core/pi/codexSearch.ts` | `src/process/ported/core/pi/codexSearch.ts` |
| `src/core/pi/correctionTool.ts` | `src/process/ported/core/pi/correctionTool.ts` |
| `src/core/pi/crewmateTaskTools.ts` | `src/process/ported/core/pi/crewmateTaskTools.ts` |
| `src/core/pi/crewTools.ts` | `src/process/ported/core/pi/crewTools.ts` |
| `src/core/pi/forgeTools.ts` | `src/process/ported/core/pi/forgeTools.ts` |
| `src/core/pi/generateImageTool.ts` | `src/process/ported/core/pi/generateImageTool.ts` |
| `src/core/pi/integrationTools.ts` | `src/process/ported/core/pi/integrationTools.ts` |
| `src/core/pi/locateTool.ts` | `src/process/ported/core/pi/locateTool.ts` |
| `src/core/pi/openWorkTool.ts` | `src/process/ported/core/pi/openWorkTool.ts` |
| `src/core/pi/panelTools.ts` | `src/process/ported/core/pi/panelTools.ts` |
| `src/core/pi/personalizeTool.ts` | `src/process/ported/core/pi/personalizeTool.ts` |
| `src/core/pi/pluginTools.ts` | `src/process/ported/core/pi/pluginTools.ts` |
| `src/core/pi/projectReadTools.ts` | `src/process/ported/core/pi/projectReadTools.ts` |
| `src/core/pi/scheduleTools.ts` | `src/process/ported/core/pi/scheduleTools.ts` |
| `src/core/pi/secretTools.ts` | `src/process/ported/core/pi/secretTools.ts` |
| `src/core/pi/supervisionTools.ts` | `src/process/ported/core/pi/supervisionTools.ts` |
| `src/core/pi/taskTools.ts` | `src/process/ported/core/pi/taskTools.ts` |
| `src/core/pi/webReadTool.ts` | `src/process/ported/core/pi/webReadTool.ts` |
| `src/core/pi/webSearchTool.ts` | `src/process/ported/core/pi/webSearchTool.ts` |
| `src/core/prompts/captainWait.ts` | `src/process/ported/core/prompts/captainWait.ts` |
| `src/core/prompts/requiredActionWords.ts` | `src/process/ported/core/prompts/requiredActionWords.ts` |
| `src/core/prompts/startDirection.ts` | `src/process/ported/core/prompts/startDirection.ts` |
| `src/core/session/answerPages.ts` | `src/process/ported/core/session/answerPages.ts` |
| `src/core/session/tools.ts` | `src/process/ported/core/session/tools.ts` |
| `src/core/tasks/projectKey.ts` | `src/process/ported/core/tasks/projectKey.ts` |
| `src/core/tasks/reportEntry.ts` | `src/process/ported/core/tasks/reportEntry.ts` |
| `src/core/tasks/taskQuery.ts` | `src/process/ported/core/tasks/taskQuery.ts` |
| `src/core/workspace/projectReads.ts` | `src/process/ported/core/workspace/projectReads.ts` |
| `src/core/workspace/taskBranches.ts` | `src/process/ported/core/workspace/taskBranches.ts` |
| `src/shared/checkRepair.ts` | `src/process/ported/shared/checkRepair.ts` |
| `src/shared/crewStopOwners.ts` | `src/process/ported/shared/crewStopOwners.ts` |
| `src/shared/deliveryFacts.ts` | `src/process/ported/shared/deliveryFacts.ts` |
| `src/shared/deviceNames.ts` | `src/process/ported/shared/deviceNames.ts` |
| `src/shared/holds.ts` | `src/process/ported/shared/holds.ts` |
| `src/shared/i18n/format.ts` | `src/process/ported/shared/i18n/format.ts` |
| `src/shared/loadCommand.ts` | `src/process/ported/shared/loadCommand.ts` |
| `src/shared/modelSlots.ts` | `src/process/ported/shared/modelSlots.ts` |
| `src/shared/planParts.ts` | `src/process/ported/shared/planParts.ts` |
| `src/shared/recovery.ts` | `src/process/ported/shared/recovery.ts` |
| `src/shared/routingPolicy.ts` | `src/process/ported/shared/routingPolicy.ts` |
| `src/shared/taskBrowser.ts` | `src/process/ported/shared/taskBrowser.ts` |
| `src/shared/taskTitle.ts` | `src/process/ported/shared/taskTitle.ts` |

### Waiting (1)

| Infinitary | Why |
|---|---|
| `src/core/axi/crewCommandTool.ts` | Held at `src/process/ported/core/axi/crewCommandTool.ts`. A crewmate's command tool, for a seat whose shell cannot carry the app's commands. Its description is a template completed by words written inside the functions that build the tool for each carrier (the sandboxed channel's and a held seat's), which neither a cut nor the tool data takes without the code around them. Waits for step 8 (own sessions), which decides whether Crew's crewmates need it and how its words are held. Only the launcher's words for a command that cannot reach the app are held today, lifted, and the card command reads them. |

### Not ported (7)

| Infinitary | Why |
|---|---|
| `src/core/axi/protocol.ts` | What passes between Infinitary and the process that runs a command: types only. Crew's command reaches its backend through Pomade; its stand-in (src/process/local/) holds the one type the ported command table reads. |
| `src/core/claude/claudeTaskTools.ts` | How the Claude runtime serves the same tool spec: mechanism. The tools and words it serves are the ported ones; step 8 (own sessions on the Claude Agent SDK) builds Crew's own. |
| `src/core/pi/crewmateTools.ts` | The Pi placement of the crewmate tool spec: mechanism, with no words of its own. |
| `src/core/pi/fencedTools.ts` | A fenced session's file reads are Pi's own read, grep and ls tools, whose words are Pi's, not Infinitary's; the fence is mechanism. |
| `src/core/pi/toolSpec.ts` | How Pi serves a bound tool and coerces its arguments: mechanism, with no words an agent reads. |
| `src/core/session/toolArgs.ts` | Checks a call's arguments against the tool's schema with zod, whose words are zodRefusal's. The card command checks a call's shape with Crew's own reading of the schema (src/cards/callShape.ts). |
| `src/shared/changePresentation.ts` | Crew holds it only as a stand-in (src/process/local/shared/changePresentation.ts): the forge tools pass its zod schemas to a parameter by name. The change story's format is mechanism, and each parameter holds its description, not its shape. |

## Messages (160)

### Ported (106)

| Infinitary | Crew |
|---|---|
| `src/core/batches/lineBehind.ts` | `src/process/ported/core/batches/lineBehind.ts` |
| `src/core/integrations/commandWords.ts` | `src/process/ported/core/integrations/commandWords.ts` |
| `src/core/jobs/jobManager.ts` | `src/process/ported/core/jobs/jobManager.ts` |
| `src/core/knowledge/directions.ts` | `src/process/ported/core/knowledge/directions.ts` |
| `src/core/orchestrator/captainOverrides.ts` | `src/process/ported/core/orchestrator/captainOverrides.ts` |
| `src/core/orchestrator/captainWakes.ts` | `src/process/ported/core/orchestrator/captainWakes.ts` |
| `src/core/orchestrator/cardActions.ts` | `src/process/ported/core/orchestrator/cardActions.ts` |
| `src/core/orchestrator/cardMutationText.ts` | `src/process/ported/core/orchestrator/cardMutationText.ts` |
| `src/core/orchestrator/cardService.ts` | `src/process/ported/core/orchestrator/cardService.ts` |
| `src/core/orchestrator/cardText.ts` | `src/process/ported/core/orchestrator/cardText.ts` |
| `src/core/orchestrator/cardThreads.ts` | `src/process/ported/core/orchestrator/cardThreads.ts` |
| `src/core/orchestrator/carefulReview.ts` | `src/process/ported/core/orchestrator/carefulReview.ts` |
| `src/core/orchestrator/ciFact.ts` | `src/process/ported/core/orchestrator/ciFact.ts` |
| `src/core/orchestrator/crewmateCards.ts` | `src/process/ported/core/orchestrator/crewmateCards.ts` |
| `src/core/orchestrator/crewSession.ts` | `src/process/ported/core/orchestrator/crewSession.ts` |
| `src/core/orchestrator/crewStartedWords.ts` | `src/process/ported/core/orchestrator/crewStartedWords.ts` |
| `src/core/orchestrator/deliveryWakes.ts` | `src/process/ported/core/orchestrator/deliveryWakes.ts` |
| `src/core/orchestrator/doneClose.ts` | `src/process/ported/core/orchestrator/doneClose.ts` |
| `src/core/orchestrator/endedCards.ts` | `src/process/ported/core/orchestrator/endedCards.ts` |
| `src/core/orchestrator/firstmateTaskTools.ts` | `src/process/ported/core/orchestrator/firstmateTaskTools.ts` |
| `src/core/orchestrator/handedPictures.ts` | `src/process/ported/core/orchestrator/handedPictures.ts` |
| `src/core/orchestrator/heldMergeWake.ts` | `src/process/ported/core/orchestrator/heldMergeWake.ts` |
| `src/core/orchestrator/holds.ts` | `src/process/ported/core/orchestrator/holds.ts` |
| `src/core/orchestrator/hostOps.ts` | `src/process/ported/core/orchestrator/hostOps.ts` |
| `src/core/orchestrator/idleLadder.ts` | `src/process/ported/core/orchestrator/idleLadder.ts` |
| `src/core/orchestrator/idleWakes.ts` | `src/process/ported/core/orchestrator/idleWakes.ts` |
| `src/core/orchestrator/inPlaceBriefs.ts` | `src/process/ported/core/orchestrator/inPlaceBriefs.ts` |
| `src/core/orchestrator/intake.ts` | `src/process/ported/core/orchestrator/intake.ts` |
| `src/core/orchestrator/intentBrief.ts` | `src/process/ported/core/orchestrator/intentBrief.ts` |
| `src/core/orchestrator/jobWakes.ts` | `src/process/ported/core/orchestrator/jobWakes.ts` |
| `src/core/orchestrator/mainCheckWake.ts` | `src/process/ported/core/orchestrator/mainCheckWake.ts` |
| `src/core/orchestrator/mergeAuthorization.ts` | `src/process/ported/core/orchestrator/mergeAuthorization.ts` |
| `src/core/orchestrator/mergeIssuerWords.ts` | `src/process/ported/core/orchestrator/mergeIssuerWords.ts` |
| `src/core/orchestrator/namedModel.ts` | `src/process/ported/core/orchestrator/namedModel.ts` |
| `src/core/orchestrator/noticeWakes.ts` | `src/process/ported/core/orchestrator/noticeWakes.ts` |
| `src/core/orchestrator/openRefusalWords.ts` | `src/process/ported/core/orchestrator/openRefusalWords.ts` |
| `src/core/orchestrator/outageWakes.ts` | `src/process/ported/core/orchestrator/outageWakes.ts` |
| `src/core/orchestrator/planCritiqueWords.ts` | `src/process/ported/core/orchestrator/planCritiqueWords.ts` |
| `src/core/orchestrator/quietLook.ts` | `src/process/ported/core/orchestrator/quietLook.ts` |
| `src/core/orchestrator/readerData.ts` | `src/process/ported/core/orchestrator/readerData.ts` |
| `src/core/orchestrator/reportPlausibility.ts` | `src/process/ported/core/orchestrator/reportPlausibility.ts` |
| `src/core/orchestrator/reportWakes.ts` | `src/process/ported/core/orchestrator/reportWakes.ts` |
| `src/core/orchestrator/restartStanding.ts` | `src/process/ported/core/orchestrator/restartStanding.ts` |
| `src/core/orchestrator/reviewHistory.ts` | `src/process/ported/core/orchestrator/reviewHistory.ts` |
| `src/core/orchestrator/ruleNotes.ts` | `src/process/ported/core/orchestrator/ruleNotes.ts` |
| `src/core/orchestrator/rulePointer.ts` | `src/process/ported/core/orchestrator/rulePointer.ts` |
| `src/core/orchestrator/settleWords.ts` | `src/process/ported/core/orchestrator/settleWords.ts` |
| `src/core/orchestrator/startWakes.ts` | `src/process/ported/core/orchestrator/startWakes.ts` |
| `src/core/orchestrator/storyHostWords.ts` | `src/process/ported/core/orchestrator/storyHostWords.ts` |
| `src/core/orchestrator/tagSuggestionNote.ts` | `src/process/ported/core/orchestrator/tagSuggestionNote.ts` |
| `src/core/orchestrator/taskDrop.ts` | `src/process/ported/core/orchestrator/taskDrop.ts` |
| `src/core/orchestrator/turnWakes.ts` | `src/process/ported/core/orchestrator/turnWakes.ts` |
| `src/core/orchestrator/unknownRepoRefusal.ts` | `src/process/ported/core/orchestrator/unknownRepoRefusal.ts` |
| `src/core/orchestrator/waitingWords.ts` | `src/process/ported/core/orchestrator/waitingWords.ts` |
| `src/core/orchestrator/wakes.ts` | `src/process/ported/core/orchestrator/wakes.ts` |
| `src/core/overflow.ts` | `src/process/ported/core/overflow.ts` |
| `src/core/personal/panelReadWords.ts` | `src/process/ported/core/personal/panelReadWords.ts` |
| `src/core/pi/cardImages.ts` | `src/process/ported/core/pi/cardImages.ts` |
| `src/core/pictureFormat.ts` | `src/process/ported/core/pictureFormat.ts` |
| `src/core/placed/lineWait.ts` | `src/process/ported/core/placed/lineWait.ts` |
| `src/core/prompts/appCardThread.ts` | `src/process/ported/core/prompts/appCardThread.ts` |
| `src/core/prompts/browserSlotFree.ts` | `src/process/ported/core/prompts/browserSlotFree.ts` |
| `src/core/prompts/choiceCarried.ts` | `src/process/ported/core/prompts/choiceCarried.ts` |
| `src/core/prompts/heldMergeGuide.ts` | `src/process/ported/core/prompts/heldMergeGuide.ts` |
| `src/core/prompts/pageUnanswered.ts` | `src/process/ported/core/prompts/pageUnanswered.ts` |
| `src/core/prompts/timeZone.ts` | `src/process/ported/core/prompts/timeZone.ts` |
| `src/core/secrets/commandWords.ts` | `src/process/ported/core/secrets/commandWords.ts` |
| `src/core/storage/projectStore.ts` | `src/process/ported/core/storage/projectStore.ts` |
| `src/core/tasks/crewFilings.ts` | `src/process/ported/core/tasks/crewFilings.ts` |
| `src/core/tasks/firstmateTasks.ts` | `src/process/ported/core/tasks/firstmateTasks.ts` |
| `src/core/tasks/taskDeliveries.ts` | `src/process/ported/core/tasks/taskDeliveries.ts` |
| `src/core/tasks/taskGraph.ts` | `src/process/ported/core/tasks/taskGraph.ts` |
| `src/core/tasks/taskLinkWrites.ts` | `src/process/ported/core/tasks/taskLinkWrites.ts` |
| `src/core/tasks/taskResult.ts` | `src/process/ported/core/tasks/taskResult.ts` |
| `src/core/tasks/waitCycles.ts` | `src/process/ported/core/tasks/waitCycles.ts` |
| `src/shared/actions.ts` | `src/process/ported/shared/actions.ts` |
| `src/shared/attachments.ts` | `src/process/ported/shared/attachments.ts` |
| `src/shared/automation.ts` | `src/process/ported/shared/automation.ts` |
| `src/shared/batches.ts` | `src/process/ported/shared/batches.ts` |
| `src/shared/captainAllowances.ts` | `src/process/ported/shared/captainAllowances.ts` |
| `src/shared/cardAnswerLines.ts` | `src/process/ported/shared/cardAnswerLines.ts` |
| `src/shared/cardAnswers.ts` | `src/process/ported/shared/cardAnswers.ts` |
| `src/shared/cardLeave.ts` | `src/process/ported/shared/cardLeave.ts` |
| `src/shared/cardNotes.ts` | `src/process/ported/shared/cardNotes.ts` |
| `src/shared/feedback.ts` | `src/process/ported/shared/feedback.ts` |
| `src/shared/files.ts` | `src/process/ported/shared/files.ts` |
| `src/shared/folderRefresh.ts` | `src/process/ported/shared/folderRefresh.ts` |
| `src/shared/forge.ts` | `src/process/ported/shared/forge.ts` |
| `src/shared/forgeKinds.ts` | `src/process/ported/shared/forgeKinds.ts` |
| `src/shared/i18n/current.ts` | `src/process/ported/shared/i18n/current.ts` |
| `src/shared/i18n/languages.ts` | `src/process/ported/shared/i18n/languages.ts` |
| `src/shared/i18n/messages/en/card.json` | `src/process/ported/shared/i18n/messages/en/card.json` |
| `src/shared/i18n/messages/en/merge.json` | `src/process/ported/shared/i18n/messages/en/merge.json` |
| `src/shared/integrations.ts` | `src/process/ported/shared/integrations.ts` |
| `src/shared/load.ts` | `src/process/ported/shared/load.ts` |
| `src/shared/mergeHeld.ts` | `src/process/ported/shared/mergeHeld.ts` |
| `src/shared/outsideData.ts` | `src/process/ported/shared/outsideData.ts` |
| `src/shared/quotaSignals.ts` | `src/process/ported/shared/quotaSignals.ts` |
| `src/shared/refusalList.ts` | `src/process/ported/shared/refusalList.ts` |
| `src/shared/repos.ts` | `src/process/ported/shared/repos.ts` |
| `src/shared/servedFrame.ts` | `src/process/ported/shared/servedFrame.ts` |
| `src/shared/taskPlan.ts` | `src/process/ported/shared/taskPlan.ts` |
| `src/shared/textCut.ts` | `src/process/ported/shared/textCut.ts` |
| `src/shared/through.ts` | `src/process/ported/shared/through.ts` |
| `src/shared/updateWords.ts` | `src/process/ported/shared/updateWords.ts` |
| `src/shared/vocabulary.ts` | `src/process/ported/shared/vocabulary.ts` |

### Waiting (2)

| Infinitary | Why |
|---|---|
| `src/core/orchestrator/reportIntake.ts` | Held at `src/process/ported/core/orchestrator/reportIntake.ts`. Four texts cannot be lifted without porting mechanism, named with their reasons in the row's leave: the validation receipt joined to a report (upstream line 521) and the field name in the first mate's cut mark (line 848) sit in expressions that call the object or a local closure, and the saved-plan receipts (lines 685, 1154-1155) read the clock through the object. Every other text comes through the lifted words. Waits for the lead's call on those four. |
| `src/core/orchestrator/settleRefusals.ts` | Held at `src/process/ported/core/orchestrator/settleRefusals.ts`. One text cannot be lifted without porting mechanism: the keep-instead way's label (upstream line 125) reads the host and the task's batch through inOwnBatch. Every other refusal comes through the lifted words. Waits for the lead's call on that label. |

### Not ported (52)

| Infinitary | Why |
|---|---|
| `src/core/decisions/correctionTypes.ts` | Crew holds it only as a stand-in (src/process/local/core/decisions/correctionTypes.ts): the notice wakes read its correction types, which upstream derives from zod schemas: mechanism. |
| `src/core/devices/captainPlaces.ts` | Crew holds it only as a stand-in (src/process/local/core/devices/captainPlaces.ts): the wakes read the type of the place the captain wrote from. Telling places apart is mechanism. |
| `src/core/fontFormat.ts` | Reads a project's font file a card names by path and words why one is refused. Crew keeps copies of pictures only, so none of its checks runs. |
| `src/core/forge/index.ts` | Crew holds it only as a stand-in (src/process/local/core/forge/index.ts): the messages read its types: where a project lives and what a host answered. Reading a host is mechanism; the messages take its facts as inputs. |
| `src/core/freeze/freezeRecorder.ts` | Crew holds it only as a stand-in (src/process/local/core/freeze/freezeRecorder.ts): the notice wakes read its freeze line type. Recording a freeze is mechanism. |
| `src/core/freeze/freezeTally.ts` | Crew holds it only as a stand-in (src/process/local/core/freeze/freezeTally.ts): the notice wakes read its freeze tally types, which upstream derives from zod schemas: mechanism. |
| `src/core/gifFormat.ts` | Reads a GIF recording a card names by path and words why one is refused. Crew keeps copies of pictures only, so none of its checks runs. |
| `src/core/orchestrator/accountRefusals.ts` | All mechanism: one wake per account for the same provider refusal, keyed and kept in memory; the wake's words are in outageWakes. |
| `src/core/orchestrator/heldWords.ts` | All mechanism: which inbox rows a crewmate's conversation still holds after a failed turn, kept in memory; it holds no words. |
| `src/core/orchestrator/keptMergeStop.ts` | Crew holds it only as a stand-in (src/process/local/core/orchestrator/keptMergeStop.ts): the idle wakes read its stop type. Keeping a merge stopped is mechanism. |
| `src/core/orchestrator/seat.ts` | Crew holds it only as a stand-in (src/process/local/core/orchestrator/seat.ts): the notice wakes read its pause class. The module is the first mate's seat: the session it runs in, mechanism. |
| `src/core/orchestrator/seatDigest.ts` | Crew holds it only as a stand-in (src/process/local/core/orchestrator/seatDigest.ts): the notice wakes read its turn digest type. Making the digest is mechanism. |
| `src/core/orchestrator/settleCardFacts.ts` | What the app draws on a merge card from its task's record, mechanism. Crew holds the type of why a card is behind in a stand-in under src/process/local/ at the mirrored path, and writes the held line itself with the ported words (src/cards/heldMerge.ts). |
| `src/core/orchestrator/settleService.ts` | Crew holds it only as a stand-in (src/process/local/core/orchestrator/settleService.ts): the refusals of a settle read how a task's status is said. Settling a task is mechanism. |
| `src/core/orchestrator/threadWords.ts` | The feed's lines the captain reads (a firstmate_note broadcast to the app's window), not words served to an agent. |
| `src/core/pi/fontFaces.ts` | Finds the font files a card's style sheets name: mechanism, with no words. Crew keeps no copies of fonts. |
| `src/core/placed/crewMemoryNotices.ts` | Crew holds it only as a stand-in (src/process/local/core/placed/crewMemoryNotices.ts): the job wakes read its memory notice facts. Watching a computer's memory is mechanism. |
| `src/core/placed/diskWarning.ts` | Crew holds it only as a stand-in (src/process/local/core/placed/diskWarning.ts): the notice wakes read its volume type, served as data. Watching disks is mechanism. |
| `src/core/placed/leftBehindNotices.ts` | Crew holds it only as a stand-in (src/process/local/core/placed/leftBehindNotices.ts): the notice wakes read its left-behind types; a notice names a run's key and serves the rest as data. Finding what was left behind is mechanism. |
| `src/core/placed/quietRun.ts` | Crew holds it only as a stand-in (src/process/local/core/placed/quietRun.ts): the job wakes read its quiet run facts. Watching a run is mechanism. |
| `src/core/placed/resourcePressure.ts` | Crew holds it only as a stand-in (src/process/local/core/placed/resourcePressure.ts): the notice wakes read its pressure types, served as data. Measuring pressure is mechanism. |
| `src/core/routing/placementEngine.ts` | Crew holds it only as a stand-in (src/process/local/core/routing/placementEngine.ts): the start wakes read the reason a computer was left out. Placing work is mechanism. |
| `src/core/secrets/asks.ts` | Crew holds it only as a stand-in (src/process/local/core/secrets/asks.ts): the delivery wakes read the type of an ended ask for a secret. Keeping secrets is mechanism. |
| `src/core/secrets/bring.ts` | Crew holds it only as a stand-in (src/process/local/core/secrets/bring.ts): the delivery wakes read the type of an ended move of secrets. Keeping secrets is mechanism. |
| `src/core/secrets/requests.ts` | Crew holds it only as a stand-in (src/process/local/core/secrets/requests.ts): the messages read its use receipt types. Running a command with secrets is mechanism. |
| `src/core/session/answerFiles.ts` | Serves an answer too long for the model as a file, mechanism. Crew's stand-in under src/process/local/ holds the longest answer served whole. |
| `src/core/session/session.ts` | Crew holds it only as a stand-in (src/process/local/core/session/session.ts): the messages read its renewal types. The module is the agent session: mechanism. |
| `src/core/soundFormat.ts` | Reads a sound clip a card names by path and words why one is refused. Crew keeps copies of pictures only, so none of its checks runs. |
| `src/core/storage/inboxStore.ts` | Crew holds it only as a stand-in (src/process/local/core/storage/inboxStore.ts): the wake envelope names its version. The module is the app's durable inbox: mechanism. |
| `src/core/storage/scheduleStore.ts` | Crew holds it only as a stand-in (src/process/local/core/storage/scheduleStore.ts): the notes read its automation record type, naming a rule by its name or the start of its prompt. The store of automations is mechanism. |
| `src/core/storage/taskRecordTypes.ts` | Crew holds it only as a stand-in (src/process/local/core/storage/taskRecordTypes.ts): the messages read its record types. The store of tasks is mechanism. |
| `src/core/storage/usageStore.ts` | Crew holds it only as a stand-in (src/process/local/core/storage/usageStore.ts): the turn wakes type a task's latest usage row by it. The usage ledger is mechanism. |
| `src/core/tasks/taskOrigin.ts` | Crew holds it only as a stand-in (src/process/local/core/tasks/taskOrigin.ts): the report wakes read its relayed words type. Tracing a task's origin is mechanism. |
| `src/core/videoFormat.ts` | Reads an MP4 recording a card names by path and words why one is refused. Crew keeps copies of pictures only, so none of its checks runs. |
| `src/core/workspace/repoRegistry.ts` | Crew holds it only as a stand-in (src/process/local/core/workspace/repoRegistry.ts): the messages look a repository up to name its host and list the ones a refusal passes. The list of registered repositories is mechanism. |
| `src/shared/afterMerge.ts` | Crew holds it only as a stand-in (src/process/local/shared/afterMerge.ts): the delivery wakes read its after-merge step types. Running the steps is mechanism. |
| `src/shared/authFailure.ts` | Crew holds it only as a stand-in (src/process/local/shared/authFailure.ts): the outage wakes read its cut-off class. Telling a sign-in failure apart is mechanism. |
| `src/shared/cardDecline.ts` | pomade-kit holds it (withAppDecline), and its answerCardFile accepts the Decline it adds; Crew reads the kit's (src/cards/answerButtons.ts). |
| `src/shared/devices.ts` | Crew holds it only as a stand-in (src/process/local/shared/devices.ts): the messages and the device names read its device types, which upstream derives from zod schemas: mechanism. |
| `src/shared/diskResources.ts` | Crew holds it only as a stand-in (src/process/local/shared/diskResources.ts): the notice wakes read its disk types, which upstream derives from zod schemas; a notice names the fields typed and serves the rest as data. The disk watch is mechanism. |
| `src/shared/i18n/messages.generated.ts` | Crew holds it only as a stand-in (src/process/local/shared/i18n/messages.generated.ts): the app builds the module from its message catalog when it is built, so it is not a file at the pin. The ported text reads only the English words it names, from the ported catalog. |
| `src/shared/i18n/said.ts` | The app's i18n machinery, which words a message in the reader's language from the generated message catalog: mechanism. The two English words the ported messages read through it come from the ported English catalog, through Crew's stand-in. |
| `src/shared/placement.ts` | Crew holds it only as a stand-in (src/process/local/shared/placement.ts): the start wakes read its placement types, which upstream derives from zod schemas: mechanism. |
| `src/shared/planCritique.ts` | Crew holds it only as a stand-in (src/process/local/shared/planCritique.ts): the plan critique words read its finding type. Its schema and verdict reading are the report intake's mechanism. |
| `src/shared/projectSetup.ts` | Crew holds it only as a stand-in (src/process/local/shared/projectSetup.ts): the wakes read its outcome types. Setting a project up is mechanism. |
| `src/shared/pullComments.ts` | Crew holds it only as a stand-in (src/process/local/shared/pullComments.ts): the delivery wakes read its comment fact type. Reading a pull request's comments is mechanism. |
| `src/shared/resources.ts` | Crew holds it only as a stand-in (src/process/local/shared/resources.ts): the notice wakes read its reading type, which upstream derives from a zod schema; a notice serves it as data. |
| `src/shared/tagCheck.ts` | Crew holds it only as a stand-in (src/process/local/shared/tagCheck.ts): the tag suggestion note reads its reach type, which upstream derives from a zod schema: mechanism. |
| `src/shared/tasks.ts` | Crew holds it only as a stand-in (src/process/local/shared/tasks.ts): the idle wakes read its crew stop type, which upstream derives from a zod schema. The rest is the task's schemas: mechanism. |
| `src/shared/toolCompletion.ts` | Crew holds it only as a stand-in (src/process/local/shared/toolCompletion.ts): the turn wakes read its repetition types. Counting repeated tool calls is mechanism. |
| `src/shared/writeAsk.ts` | Crew holds it only as a stand-in (src/process/local/shared/writeAsk.ts): the wakes read its outcome type. Asking to write somewhere outside is mechanism. |
| `src/shared/zodRefusal.ts` | Words what zod found wrong with a value. Crew checks a call's shape with its own reading of the schema (src/cards/callShape.ts); the stand-in under src/process/local/ hands those words on. |

## Other (20)

### Waiting (15)

| Infinitary | Why |
|---|---|
| `resources/personal-workspace/skills/clock-timer-scratchpad/SKILL.md` | Held at `resources/process/personal-workspace/skills/clock-timer-scratchpad/SKILL.md`. The personal workspace: Crew has no workspace of the Owner's own, with panels and its skills, yet. |
| `resources/personal-workspace/skills/github-prs/SKILL.md` | Held at `resources/process/personal-workspace/skills/github-prs/SKILL.md`. The personal workspace: Crew has no workspace of the Owner's own, with panels and its skills, yet. |
| `resources/personal-workspace/skills/personal-panel/parts/lesson/manifest.json` | Held at `resources/process/personal-workspace/skills/personal-panel/parts/lesson/manifest.json`. The personal workspace: the tested lesson panel template that a skill tells an agent to copy into the workspace; Crew has no such workspace yet. |
| `resources/personal-workspace/skills/personal-panel/parts/lesson/panel.css` | Held at `resources/process/personal-workspace/skills/personal-panel/parts/lesson/panel.css`. The personal workspace: the tested lesson panel template that a skill tells an agent to copy into the workspace; Crew has no such workspace yet. |
| `resources/personal-workspace/skills/personal-panel/parts/lesson/panel.tsx` | Held at `resources/process/personal-workspace/skills/personal-panel/parts/lesson/panel.tsx`. The personal workspace: the tested lesson panel template that a skill tells an agent to copy into the workspace; Crew has no such workspace yet. |
| `resources/personal-workspace/skills/personal-panel/parts/lesson/record.ts` | Held at `resources/process/personal-workspace/skills/personal-panel/parts/lesson/record.ts`. The personal workspace: the tested lesson panel template that a skill tells an agent to copy into the workspace; Crew has no such workspace yet. |
| `resources/personal-workspace/skills/personal-panel/parts/lesson/server.ts` | Held at `resources/process/personal-workspace/skills/personal-panel/parts/lesson/server.ts`. The personal workspace: the tested lesson panel template that a skill tells an agent to copy into the workspace; Crew has no such workspace yet. |
| `resources/personal-workspace/skills/personal-panel/SKILL.md` | Held at `resources/process/personal-workspace/skills/personal-panel/SKILL.md`. The personal workspace: Crew has no workspace of the Owner's own, with panels and its skills, yet. |
| `resources/personal-workspace/skills/quota/SKILL.md` | Held at `resources/process/personal-workspace/skills/quota/SKILL.md`. The personal workspace: Crew has no workspace of the Owner's own, with panels and its skills, yet. |
| `resources/personal-workspace/skills/runbooks/SKILL.md` | Held at `resources/process/personal-workspace/skills/runbooks/SKILL.md`. The personal workspace: Crew has no workspace of the Owner's own, with panels and its skills, yet. |
| `resources/personal-workspace/skills/tasks-and-feed/SKILL.md` | Held at `resources/process/personal-workspace/skills/tasks-and-feed/SKILL.md`. The personal workspace: Crew has no workspace of the Owner's own, with panels and its skills, yet. |
| `resources/personal-workspace/skills/usage/SKILL.md` | Held at `resources/process/personal-workspace/skills/usage/SKILL.md`. The personal workspace: Crew has no workspace of the Owner's own, with panels and its skills, yet. |
| `src/core/personal/seed/agentsMd.ts` | The personal workspace: the AGENTS.md Infinitary seeds a workspace with (which skill to open, what not to commit). Not ported yet; a plain port of the text when the workspace comes. |
| `src/core/prompts/liveVoiceCall.ts` | Held at `src/process/ported/core/prompts/liveVoiceCall.ts`. Live voice: Crew has no call to a first mate by voice yet. |
| `src/shared/voiceMoves.ts` | Held at `src/process/ported/shared/voiceMoves.ts`. Live voice: the moves and acts the voice names, and the refusals it hears, wait with the call. |

### Not ported (5)

| Infinitary | Why |
|---|---|
| `resources/personal-workspace/retired-skills.json` | Mechanism: the list of old skill names Infinitary deletes from a workspace when it refreshes its skills. It is no text an agent reads, and Crew's workspace has no old skills to retire. |
| `src/core/call/voiceSession.ts` | Crew holds it only as a stand-in (src/process/local/core/call/voiceSession.ts): the live voice prompt reads its types. The module is the call's socket session: mechanism. |
| `src/shared/cardQuestions.ts` | Crew holds it only as a stand-in (src/process/local/shared/cardQuestions.ts): the live voice prompt reads the shape of one question of a card. Reading a card's body into questions is mechanism. |
| `src/shared/keyboardCommands.ts` | Crew holds it only as a stand-in (src/process/local/shared/keyboardCommands.ts): the voice moves read it only to check that each move names a command of the window, which Crew's window does not have yet. The window's command table is text for a person, not an agent. |
| `src/shared/liveVoice.ts` | Crew holds it only as a stand-in (src/process/local/shared/liveVoice.ts): the live voice prompt reads the type of the place a card stood before a voice move. The rest is the call's mechanism. |
