import { expect, test } from "vitest";
import { createFlow, interviewReducer, type Event } from "./interviewFlow";

const initialFlow = createFlow("continuous");
test("finish preserves in-progress transcription and ignores stale analysis", () => {
  const recording = { ...initialFlow, phase: "recording" as const };
  const ending = interviewReducer(recording, { type: "finish" });
  expect(ending.phase).toBe("transcribing");
  expect(
    interviewReducer(ending, { type: "transcribed", requestId: 1 }).phase,
  ).toBe("wrapping_up");
  expect(interviewReducer(ending, { type: "transcribed", requestId: 0 })).toBe(
    ending,
  );
});
test("follow-up cap prevents a third probe", () => {
  const state = {
    ...initialFlow,
    phase: "choosing_next" as const,
    followups: 2,
  };
  expect(interviewReducer(state, { type: "another_followup" })).toBe(state);
  expect(interviewReducer(state, { type: "next" }).followups).toBe(0);
});

test("a main answer and follow-up lead to a new bank question", () => {
  let state = initialFlow;
  for (const event of [
    { type: "intro_done" },
    { type: "asked" },
    { type: "record" },
    { type: "stop" },
  ] as const)
    state = interviewReducer(state, event);
  state = interviewReducer(state, {
    type: "transcribed",
    requestId: state.requestId,
  });
  state = interviewReducer(state, {
    type: "analyzed",
    requestId: state.requestId,
    hasFollowup: true,
  });
  expect(state.followups).toBe(1);
  for (const event of [
    { type: "asked" },
    { type: "record" },
    { type: "stop" },
  ] as const)
    state = interviewReducer(state, event);
  state = interviewReducer(state, {
    type: "transcribed",
    requestId: state.requestId,
  });
  state = interviewReducer(state, {
    type: "analyzed",
    requestId: state.requestId,
    hasFollowup: false,
  });
  expect(state.phase).toBe("choosing_next");
  state = interviewReducer(state, { type: "next" });
  expect(state.phase).toBe("asking");
  expect(state.followups).toBe(0);
});

function answer(state = createFlow("one-off")) {
  for (const event of [
    { type: "intro_done" },
    { type: "asked" },
    { type: "record" },
    { type: "stop" },
  ] as const)
    state = interviewReducer(state, event);
  return state;
}

test("a one-off interview wraps up after the first answer", () => {
  const state = interviewReducer(answer(), {
    type: "transcribed",
    requestId: 1,
  });
  expect(state.phase).toBe("wrapping_up");
});

test("a one-off interview can re-record an empty or failed answer", () => {
  const recorded = answer();
  for (const event of [
    { type: "transcribed", requestId: 1, empty: true },
    { type: "failed", requestId: 1 },
  ] satisfies Event[]) {
    const state = interviewReducer(recorded, event);
    expect(state.phase).toBe("awaiting_answer");
    expect(interviewReducer(state, { type: "record" }).phase).toBe("recording");
  }
});

test("a one-off interview offers no next question or follow-up", () => {
  const state = { ...createFlow("one-off"), phase: "choosing_next" as const };
  expect(interviewReducer(state, { type: "next" })).toBe(state);
  expect(interviewReducer(state, { type: "another_followup" })).toBe(state);
});

test("the next question keeps the interview's mode", () => {
  const state = { ...initialFlow, phase: "choosing_next" as const };
  expect(interviewReducer(state, { type: "next" }).mode).toBe("continuous");
});
