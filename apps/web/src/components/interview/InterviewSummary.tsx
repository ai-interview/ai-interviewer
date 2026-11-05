"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { EyeContactReport } from "@/components/interview/EyeContactReport";
import { CameraOffIcon } from "@/components/interview/icons";
import { getFeedback, type Feedback, type StarStatus } from "@/lib/api";
import { formatTime } from "@/lib/format";
import {
  loadCompletedInterview,
  saveCompletedInterview,
  type CompletedInterview,
} from "@/lib/interviewSession";
import { interviewTypeLabel } from "@/lib/interviewTypes";
import { findQuestion, type Question } from "@/lib/questions";

type FeedbackState =
  | { status: "loading" }
  | { status: "ready"; feedback: Feedback }
  | { status: "error"; message: string };

const STAR_PARTS = [
  { key: "situation", label: "Situation" },
  { key: "task", label: "Task" },
  { key: "action", label: "Action" },
  { key: "result", label: "Result" },
] as const;

const STATUS_STYLES: Record<StarStatus, { label: string; className: string }> =
  {
    clear: {
      label: "Clear",
      className: "bg-emerald-500/15 text-emerald-200 ring-emerald-400/30",
    },
    partial: {
      label: "Could be clearer",
      className: "bg-amber-500/15 text-amber-200 ring-amber-400/30",
    },
    missing: {
      label: "Missing",
      className: "bg-zinc-700/60 text-zinc-300 ring-white/10",
    },
  };

// Only this page writes the stored interview, so there's nothing to listen for.
const subscribeToNothing = () => () => {};

/**
 * The completion page: eye contact for the answer, then STAR coaching on the
 * transcript. The interview arrives from the interview room via sessionStorage.
 */
export function InterviewSummary({ calibrated }: { calibrated: boolean }) {
  // undefined during server rendering, where sessionStorage doesn't exist.
  const interview = useSyncExternalStore(
    subscribeToNothing,
    loadCompletedInterview,
    () => undefined,
  );

  if (interview === undefined) return null;

  const question = interview
    ? findQuestion(interview.interviewType, interview.questionId)
    : null;
  if (!interview || !question) {
    return (
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight">
          No finished interview here
        </h1>
        <p className="mt-2 text-zinc-400">
          Your results show up here right after you answer a question.
        </p>
        <Link
          href="/start"
          className="mt-6 inline-block rounded-full bg-indigo-500 px-6 py-3 text-sm font-semibold text-white transition hover:bg-indigo-400"
        >
          Start an interview
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <header>
        <p className="flex items-center gap-2 text-sm font-medium text-emerald-300">
          <CheckIcon className="h-5 w-5" />
          Interview complete
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">
          Nice work, you finished your{" "}
          {interviewTypeLabel(interview.interviewType).toLowerCase()} interview.
        </h1>
        <blockquote className="mt-4 border-l-2 border-indigo-400/60 pl-4 text-zinc-300">
          {question.text}
        </blockquote>
      </header>

      <EyeContactSection interview={interview} calibrated={calibrated} />
      <FeedbackSection interview={interview} question={question} />

      <details className="rounded-2xl bg-zinc-900 p-4 text-sm ring-1 ring-white/10">
        <summary className="cursor-pointer font-semibold select-none">
          Your answer (transcript)
          <span className="ml-2 font-normal text-zinc-500 tabular-nums">
            {formatTime(interview.durationSec * 1000)}
          </span>
        </summary>
        <p className="mt-3 leading-relaxed whitespace-pre-wrap text-zinc-300">
          {interview.transcript}
        </p>
      </details>

      <div className="flex flex-wrap justify-end gap-3">
        <Link
          href={`/interview?type=${interview.interviewType}&question=${interview.questionId}`}
          className="rounded-full bg-zinc-800 px-5 py-3 text-sm font-semibold text-zinc-100 transition hover:bg-zinc-700"
        >
          Try this question again
        </Link>
        <Link
          href="/start"
          className="rounded-full bg-indigo-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-400"
        >
          Practice another question
        </Link>
      </div>
    </div>
  );
}

function SectionHeading({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 text-lg font-semibold">{children}</h2>;
}

function EyeContactSection({
  interview,
  calibrated,
}: {
  interview: CompletedInterview;
  calibrated: boolean;
}) {
  return (
    <section>
      <SectionHeading>Eye contact</SectionHeading>
      {interview.gazeTrack ? (
        <>
          <EyeContactReport tracks={[interview.gazeTrack]} />
          <p className="mt-2 text-xs text-zinc-500">
            Eye tracking can be inaccurate depending on your setup. Camera
            position, screen size, lighting, and glasses all affect it, so treat
            these numbers as a rough guide.
            {!calibrated && (
              <>
                {" "}
                <Link
                  href="/settings"
                  className="text-indigo-300 hover:underline"
                >
                  Calibrating in Settings
                </Link>{" "}
                can make it more accurate.
              </>
            )}
          </p>
        </>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-xl bg-zinc-800/60 px-4 py-10 text-center text-zinc-400 ring-1 ring-white/10">
          <CameraOffIcon className="h-8 w-8 text-zinc-500" />
          <p className="font-medium text-zinc-300">Camera was not used</p>
          <p className="text-xs text-zinc-500">
            {interview.eyeContactEnabled
              ? "Turn your camera on while you answer to see eye contact stats."
              : "Eye contact tracking is turned off in Settings."}
          </p>
        </div>
      )}
    </section>
  );
}

function FeedbackSection({
  interview,
  question,
}: {
  interview: CompletedInterview;
  question: Question;
}) {
  const [state, setState] = useState<FeedbackState>(() =>
    interview.feedback
      ? { status: "ready", feedback: interview.feedback }
      : { status: "loading" },
  );
  // Effects run twice in development; ask the model only once.
  const requested = useRef(Boolean(interview.feedback));

  const request = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const feedback = await getFeedback({
        interview_type: interview.interviewType,
        question: question.text,
        competencies: question.competencies,
        transcript: interview.transcript,
      });
      saveCompletedInterview({ ...interview, feedback });
      setState({ status: "ready", feedback });
    } catch (e) {
      setState({
        status: "error",
        message: e instanceof Error ? e.message : "Feedback failed.",
      });
    }
  }, [interview, question]);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    void request();
  }, [request]);

  return (
    <section>
      <SectionHeading>Your answer, through the STAR method</SectionHeading>
      <p className="mb-4 text-sm text-zinc-400">
        Strong behavioral answers walk through the <b>S</b>ituation, your{" "}
        <b>T</b>ask, the <b>A</b>ctions you took, and the <b>R</b>esult.
        Here&apos;s how yours lined up.
      </p>

      {state.status === "loading" && (
        <div
          className="space-y-3 rounded-2xl bg-zinc-900 p-4 ring-1 ring-white/10"
          role="status"
        >
          <p className="animate-pulse text-sm text-zinc-400">
            Reviewing your answer... this can take a minute.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {STAR_PARTS.map(({ key }) => (
              <div
                key={key}
                className="h-20 animate-pulse rounded-xl bg-zinc-800"
              />
            ))}
          </div>
        </div>
      )}

      {state.status === "error" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-red-500/10 p-4 text-sm text-red-200 ring-1 ring-red-400/30">
          <p role="alert">{state.message}</p>
          <button
            type="button"
            onClick={() => void request()}
            className="rounded-full bg-zinc-800 px-4 py-2 font-semibold text-zinc-100 transition hover:bg-zinc-700"
          >
            Try again
          </button>
        </div>
      )}

      {state.status === "ready" && <FeedbackReport feedback={state.feedback} />}
    </section>
  );
}

function FeedbackReport({ feedback }: { feedback: Feedback }) {
  return (
    <div className="flex flex-col gap-6">
      <ul className="grid gap-3 sm:grid-cols-2">
        {STAR_PARTS.map(({ key, label }) => {
          const part = feedback.star[key];
          const style = STATUS_STYLES[part.status];
          return (
            <li
              key={key}
              className="rounded-xl bg-zinc-900 p-4 text-sm ring-1 ring-white/10"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-semibold">{label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs ring-1 ${style.className}`}
                >
                  {style.label}
                </span>
              </div>
              <p className="leading-relaxed text-zinc-300">
                {part.note || "No notes for this part."}
              </p>
            </li>
          );
        })}
      </ul>

      <div className="grid gap-3 sm:grid-cols-2">
        <PointList
          title="What went well"
          points={feedback.strengths}
          marker="+"
          markerClassName="text-emerald-300"
        />
        <PointList
          title="What to work on"
          points={feedback.improvements}
          marker="→"
          markerClassName="text-amber-300"
        />
      </div>

      <div className="rounded-xl bg-zinc-900 p-4 text-sm ring-1 ring-white/10">
        <h3 className="mb-2 font-semibold">From your resume</h3>
        {!feedback.used_resume ? (
          <p className="text-zinc-400">
            <Link href="/settings" className="text-indigo-300 hover:underline">
              Upload your resume in Settings
            </Link>{" "}
            to get suggestions on which of your experiences fit each question
            best.
          </p>
        ) : feedback.resume_suggestions.length === 0 ? (
          <p className="text-zinc-400">
            Nothing on your resume looked like a clearly better fit for this
            question, so the story you picked works.
          </p>
        ) : (
          <ul className="space-y-3">
            {feedback.resume_suggestions.map((suggestion, i) => (
              <li key={i}>
                <p className="text-zinc-200">
                  Consider talking about{" "}
                  <span className="font-semibold">
                    {suggestion.title}
                    {suggestion.organization && `, ${suggestion.organization}`}
                  </span>
                </p>
                <p className="mt-0.5 leading-relaxed text-zinc-400">
                  {suggestion.reason}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-xs text-zinc-500">
        AI feedback can miss context or get details wrong. Use it as a starting
        point for practice, not a verdict.
      </p>
    </div>
  );
}

function PointList({
  title,
  points,
  marker,
  markerClassName,
}: {
  title: string;
  points: string[];
  marker: string;
  markerClassName: string;
}) {
  return (
    <div className="rounded-xl bg-zinc-900 p-4 text-sm ring-1 ring-white/10">
      <h3 className="mb-2 font-semibold">{title}</h3>
      {points.length > 0 ? (
        <ul className="space-y-2">
          {points.map((point, i) => (
            <li key={i} className="flex gap-2 leading-relaxed text-zinc-300">
              <span aria-hidden className={markerClassName}>
                {marker}
              </span>
              {point}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-zinc-500">Nothing to note here.</p>
      )}
    </div>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <circle cx="12" cy="12" r="10" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}
