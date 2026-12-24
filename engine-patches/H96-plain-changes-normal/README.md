# H96 — A change is Normal unless somebody says otherwise

**What:** a task whose level nobody named is Normal (`medium`) when it builds or fixes something, whether or not it has a verified plan or reproduction to go by, and when its kind is unclear. In Infinitary such work is Hard without that basis. A plan, research, a reproduction and a review stay Hard, retrieval and a chore Simple. A level the first mate names, an on demand ask and the step up after a rejected result go before the kind, as they did. It is one table, `DEFAULT_ROUTING_POLICY` in `src/shared/routingPolicy.ts`, which every caller of `tierFor` reads.

**Why:** a fix of one line ran as Hard, on the most expensive model, because the first mate named no level. Crew's settings say what a level stands for, and in the terminals a task with no word on it is Normal.

**Infinitary's files it changes:** `src/shared/routingPolicy.ts`; the comments beside the rules in `src/core/routing/`: `policy.ts`, `kindClassifier.ts`, `decisionKindClassifier.ts`, and in `src/core/orchestrator/`: `workShape.ts`, `crewSupervisorOptions.ts`; `docs/architecture.md`.

**Its test:** `src/core/routing/policy.test.ts`. The new expectation of a level: `src/core/routing/router.test.ts`, whose tests of a Hard task name the level, as do `src/core/orchestrator/`: `crewSessions.leftModel.test.ts`, `repairConversations.test.ts`, and `tests/helpers/`: `leftModelWorld.ts`, `crewHarnessGit.ts`; `src/core/routing/modelWhy.test.ts` with `tests/e2e/modelWhyRecords.ts`, and `src/core/orchestrator/`: `intake.taskGraph.test.ts`, `crewPrograms.test.ts`, `starts.classify.test.ts`, and `src/core/placed/placedCutOff.test.ts`.
