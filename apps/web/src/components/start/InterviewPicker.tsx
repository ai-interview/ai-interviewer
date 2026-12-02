"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { QuestionSelect } from "@/components/start/QuestionSelect";
import {
  INTERVIEW_MODES,
  interviewTypeLabel,
  type InterviewMode,
  type InterviewTypeId,
} from "@/lib/interviewTypes";
import { questionsFor } from "@/lib/questions";

/** What each type's own questions dig into. Kept here so the lib stays free of UI copy. */
const TYPE_FOCUS: Record<InterviewTypeId, string> = {
  "software-engineering": "Hard bugs, trade-offs, and code reviews.",
  "data-science": "Messy data, wrong models, and changing minds.",
  "product-management": "Saying no, aligning people, and launches.",
  design: "User research and defending a design.",
  marketing: "Campaigns, tight budgets, and launches.",
  sales: "Lost deals and difficult customers.",
  finance: "Catching errors and pushing back on leadership.",
  general: "The classics: conflict, failure, and leadership.",
};

/** Each format drawn as the conversation it produces. */
const MODE_FLOW: Record<InterviewMode, string[]> = {
  continuous: ["Question", "Follow-up", "Follow-up", "Next…"],
  "one-off": ["Question", "Feedback"],
};

/**
 * Step 1 picks an interview type; that unlocks step 2, its behavioral
 * questions. Step 3 picks whether follow-ups and more questions come after.
 */
export function InterviewPicker({
  choices,
}: {
  choices: readonly { id: InterviewTypeId; label: string }[];
}) {
  const [type, setType] = useState<InterviewTypeId | null>(null);
  const [questionId, setQuestionId] = useState<string | null>(null);
  const [mode, setMode] = useState<InterviewMode>("continuous");
  const questions = type ? questionsFor(type) : [];
  const modeLabel = INTERVIEW_MODES.find((m) => m.id === mode)?.label;

  const chooseType = (id: InterviewTypeId) => {
    setType(id);
    // The shared questions exist for every type, but a fresh pick reads clearer.
    setQuestionId(null);
  };

  return (
    <div className="flex flex-col gap-14">
      <section>
        <StepHeading step={1} title="Choose an interview." active>
          Pick the one closest to your role.
        </StepHeading>
        <ul className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          {choices.map((choice) => {
            const selected = choice.id === type;
            return (
              <li key={choice.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => chooseType(choice.id)}
                  className={`card flex h-full w-full flex-col items-start p-4 text-left sm:p-5 ${
                    selected ? "card-selected" : ""
                  }`}
                >
                  <span className="font-semibold tracking-tight">
                    {choice.label}
                  </span>
                  <span className="mt-1 text-[13px] leading-snug text-muted sm:text-sm sm:leading-relaxed">
                    {TYPE_FOCUS[choice.id]}
                  </span>
                  <span
                    className={`mt-auto pt-4 text-xs sm:pt-5 font-medium tabular-nums ${
                      selected ? "text-link" : "text-sand"
                    }`}
                  >
                    {questionsFor(choice.id).length} questions
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section inert={!type} className={type ? "" : "opacity-40"}>
        <StepHeading step={2} title="Pick a question." active={!!type}>
          Each one lists the skills it tests.
        </StepHeading>
        {type ? (
          <QuestionSelect
            questions={questions}
            value={questionId}
            onChange={setQuestionId}
          />
        ) : (
          <p className="rounded-xl border border-dashed border-track px-4 py-3.5 text-sm text-muted">
            Choose an interview above to see its questions.
          </p>
        )}
      </section>

      <section>
        <StepHeading step={3} title="Choose a format." active>
          How long the conversation runs.
        </StepHeading>
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">Interview format</legend>
          {INTERVIEW_MODES.map((option) => {
            const selected = option.id === mode;
            return (
              <label
                key={option.id}
                className={`card block cursor-pointer p-5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-3 has-[:focus-visible]:outline-accent ${
                  selected ? "card-selected" : ""
                }`}
              >
                <input
                  type="radio"
                  name="mode"
                  value={option.id}
                  checked={selected}
                  onChange={() => setMode(option.id)}
                  className="sr-only"
                />
                <span className="block font-semibold tracking-tight">
                  {option.label}
                </span>
                <span className="mt-1 block text-sm leading-relaxed text-muted">
                  {option.description}
                </span>
                <Flow steps={MODE_FLOW[option.id]} selected={selected} />
              </label>
            );
          })}
        </fieldset>
      </section>

      <div className="flex flex-col gap-4 border-t border-edge pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted" aria-live="polite">
          {type && questionId ? (
            <>
              <span className="font-medium text-foreground">
                {interviewTypeLabel(type)}
              </span>{" "}
              · {modeLabel}
            </>
          ) : type ? (
            "Pick a question to start."
          ) : (
            "Choose an interview and a question to start."
          )}
        </p>
        {type && questionId ? (
          <Link
            href={`/interview?type=${type}&question=${questionId}&mode=${mode}`}
            className="action action-primary px-7"
          >
            Start interview
          </Link>
        ) : (
          <span aria-disabled="true" className="action px-7">
            Start interview
          </span>
        )}
      </div>
    </div>
  );
}

/** A format's turns as a row of pills joined by short rules. */
function Flow({ steps, selected }: { steps: string[]; selected: boolean }) {
  return (
    <span aria-hidden className="mt-5 flex flex-wrap items-center gap-y-2">
      {steps.map((step, index) => (
        <span key={index} className="flex items-center">
          {index > 0 && <span className="h-px w-3 bg-track" />}
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
              selected && index === 0
                ? "border-accent bg-accent text-white"
                : selected
                  ? "border-accent/40 text-link"
                  : "border-edge text-muted"
            }`}
          >
            {step}
          </span>
        </span>
      ))}
    </span>
  );
}

/** A big numeral and a two-tone heading: the step in ink, the hint in grey. */
function StepHeading({
  step,
  title,
  active,
  children,
}: {
  step: number;
  title: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <div className="mb-5 flex items-baseline gap-4">
      <span
        aria-hidden
        className={`font-mono text-sm font-medium tabular-nums ${active ? "text-sand" : "text-muted"}`}
      >
        0{step}
      </span>
      <h2 className="text-xl font-semibold tracking-tight text-balance sm:text-2xl">
        {title} <span className="text-muted">{children}</span>
      </h2>
    </div>
  );
}
