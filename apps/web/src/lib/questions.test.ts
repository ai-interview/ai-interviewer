import { describe, expect, it, test } from "vitest";

import { INTERVIEW_TYPES } from "./interviewTypes";
import {
  QUESTIONS,
  findQuestion,
  questionsFor,
  nextQuestion,
} from "./questions";

describe("questions", () => {
  it("has unique ids", () => {
    const ids = QUESTIONS.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives every interview type the shared questions", () => {
    const shared = QUESTIONS.filter((q) => !q.types);
    for (const { id } of INTERVIEW_TYPES) {
      expect(questionsFor(id)).toEqual(expect.arrayContaining(shared));
    }
  });

  it("lists a type's own questions first", () => {
    expect(questionsFor("sales")[0].types).toContain("sales");
  });

  it("only finds questions that belong to the type", () => {
    expect(findQuestion("sales", "sales-lost-deal")?.id).toBe(
      "sales-lost-deal",
    );
    expect(findQuestion("design", "sales-lost-deal")).toBeNull();
    expect(findQuestion("design", "failure")?.id).toBe("failure");
    expect(findQuestion("design", undefined)).toBeNull();
  });
});

test("next question excludes all previously asked IDs", () => {
  const questions = questionsFor("general");
  expect(nextQuestion("general", [questions[0].id])?.id).toBe(questions[1].id);
  expect(
    nextQuestion(
      "general",
      questions.map((q) => q.id),
    ),
  ).toBeNull();
});
