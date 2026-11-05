"use client";

import Link from "next/link";
import { useState } from "react";

import { type InterviewTypeId } from "@/lib/interviewTypes";
import { questionsFor } from "@/lib/questions";

/** Step 1 picks an interview type; that unlocks step 2, its behavioral questions. */
export function InterviewPicker({
  choices,
}: {
  choices: readonly { id: InterviewTypeId; label: string }[];
}) {
  const [type, setType] = useState<InterviewTypeId | null>(null);
  const [questionId, setQuestionId] = useState<string | null>(null);
  const questions = type ? questionsFor(type) : [];

  const chooseType = (id: InterviewTypeId) => {
    setType(id);
    // The shared questions exist for every type, but a fresh pick reads clearer.
    setQuestionId(null);
  };

  return (
    <div className="flex flex-col gap-10">
      <section>
        <StepHeading step={1} title="Choose an interview" />
        <ul className="grid gap-3 sm:grid-cols-2">
          {choices.map((choice) => {
            const selected = choice.id === type;
            return (
              <li key={choice.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => chooseType(choice.id)}
                  className={`flex w-full items-center justify-between rounded-2xl px-5 py-4 text-left text-sm font-medium ring-1 transition ${
                    selected
                      ? "bg-indigo-500/20 text-indigo-100 ring-indigo-400/60"
                      : "bg-zinc-900 ring-white/10 hover:bg-zinc-800 hover:ring-indigo-400/60"
                  }`}
                >
                  {choice.label}
                  {selected && (
                    <span aria-hidden className="text-indigo-300">
                      ✓
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section inert={!type} className={type ? "" : "opacity-40"}>
        <StepHeading step={2} title="Pick a question" />
        {type ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Behavioral questions</legend>
            {questions.map((question) => {
              const selected = question.id === questionId;
              return (
                <label
                  key={question.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl px-4 py-3 text-sm ring-1 transition ${
                    selected
                      ? "bg-indigo-500/20 text-indigo-50 ring-indigo-400/60"
                      : "bg-zinc-900 text-zinc-200 ring-white/10 hover:bg-zinc-800"
                  }`}
                >
                  <input
                    type="radio"
                    name="question"
                    value={question.id}
                    checked={selected}
                    onChange={() => setQuestionId(question.id)}
                    className="mt-0.5 accent-indigo-400"
                  />
                  <span className="leading-relaxed">{question.text}</span>
                </label>
              );
            })}
          </fieldset>
        ) : (
          <p className="rounded-xl bg-zinc-900 px-4 py-3 text-sm text-zinc-400 ring-1 ring-white/10">
            Choose an interview above to see its questions.
          </p>
        )}
      </section>

      <div className="flex justify-end">
        {type && questionId ? (
          <Link
            href={`/interview?type=${type}&question=${questionId}`}
            className="rounded-full bg-indigo-500 px-6 py-3 text-sm font-semibold text-white transition hover:bg-indigo-400"
          >
            Start interview →
          </Link>
        ) : (
          <span
            aria-disabled
            className="cursor-not-allowed rounded-full bg-zinc-800 px-6 py-3 text-sm font-semibold text-zinc-500"
          >
            Start interview →
          </span>
        )}
      </div>
    </div>
  );
}

function StepHeading({ step, title }: { step: number; title: string }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-300">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-zinc-800 text-xs text-zinc-400">
        {step}
      </span>
      {title}
    </h2>
  );
}
