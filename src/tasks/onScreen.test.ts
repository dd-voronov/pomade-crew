import { expect, it } from "vitest";

import { type ContinueAllAnswer, type ContinueAllRequest, type ContinueAnswer, type ContinueRequest, type PauseAnswer, type PauseRequest, type StopAnswer, type StopRequest, TASK_METHODS, type TaskList, type TaskListRequest, type TaskReadAnswer, type TaskReadRequest, TASKS_CHANGED } from "./api.ts";
import {
  SCREEN_EVENT,
  SCREEN_METHODS,
  type ScreenContinue,
  type ScreenContinueAll,
  type ScreenContinueAllRequest,
  type ScreenPause,
  type ScreenStop,
  type ScreenTaskList,
  type ScreenTaskListRequest,
  type ScreenTaskRead,
  type ScreenTaskRequest,
} from "./onScreen.ts";

/** The type check holds the shapes: each answer of the API is one the screen reads, each ask of the screen one it takes. */
const read = {
  list: (answer: TaskList): ScreenTaskList => answer,
  read: (answer: TaskReadAnswer): ScreenTaskRead => answer,
  stop: (answer: StopAnswer): ScreenStop => answer,
  pause: (answer: PauseAnswer): ScreenPause => answer,
  continue: (answer: ContinueAnswer): ScreenContinue => answer,
  continueAll: (answer: ContinueAllAnswer): ScreenContinueAll => answer,
};
const asked = {
  list: (request: ScreenTaskListRequest): TaskListRequest => request,
  read: (request: ScreenTaskRequest): TaskReadRequest => request,
  stop: (request: ScreenTaskRequest): StopRequest => request,
  pause: (request: ScreenTaskRequest): PauseRequest => request,
  continue: (request: ScreenTaskRequest): ContinueRequest => request,
  continueAll: (request: ScreenContinueAllRequest): ContinueAllRequest => request,
};

it("the screen calls the methods of the API by their names", () => {
  expect(TASK_METHODS).toMatchObject(SCREEN_METHODS);
  expect(SCREEN_EVENT).toBe(TASKS_CHANGED);
  for (const held of [read, asked]) expect(Object.keys(held).sort()).toEqual(Object.keys(SCREEN_METHODS).sort());
});
