/**
 * Work that lands locally by the host's hand is offered Review carefully as
 * a pull request is; without such a host its merge card has no such button.
 */
import { expect, it, vi } from "vitest";
import {
  completionBody,
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  SETTLE_DISCARD,
  SETTLE_MERGE,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";

fakeCrewTimersEachTest();

it.each([
  [true, ["discard", "review-carefully", "merge"]],
  [false, ["discard", "merge"]],
])("local work the host lands itself: %s", async (landsByHost, buttons) => {
  const at = setup(fakeCrewmate());
  Object.assign(at.workspace, { landsByHost });
  const { taskId } = await at.supervisor.intake.commission({
    title: "Add a timer",
    intent: intentOf("add a timer"),
    shape: { rigor_ask: "quick", autonomy_ask: false },
  });
  await tick();
  vi.spyOn(at.supervisor.facts, "taskDelivery").mockReturnValue("local-only");
  await at.specs[0]?.onCard?.({
    requiredActions: [],
    title: "Ready to merge",
    body: completionBody("<p>The timer is ready.</p><p>It is committed and its tests pass.</p>"),
    actions: [
      { id: "merge", label: "Merge", default: true, effect: SETTLE_MERGE },
      { id: "discard", label: "Discard", danger: true, effect: SETTLE_DISCARD },
    ],
  });
  await tick();
  const card = at.cards().find((each) => each.taskId === taskId);
  expect(card?.actions.map(({ id }) => id)).toEqual(buttons);
});
