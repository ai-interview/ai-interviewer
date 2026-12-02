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
import {
  getFeedback,
  getInterviewFeedback,
  type Feedback,
  type StarStatus,
} from "@/lib/api";
import { formatTime, plural } from "@/lib/format";
import {
  loadCompletedInterview,
  getInterviewSessionSnapshot,
  saveInterviewSession,
  groupTurns,
  type InterviewSession,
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
      className: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    },
    partial: {
      label: "Could be clearer",
      className: "bg-amber-50 text-amber-800 ring-amber-200",
    },
    missing: {
      label: "Missing",
      className: "bg-panel-raised text-muted ring-edge",
    },
  };

// Only this page writes the stored interview, so there's nothing to listen for.
const subscribeToNothing = () => () => {};

/**
 * The completion page: eye contact for the answer, then STAR coaching on the
 * transcript. The interview arrives from the interview room via sessionStorage.
 */
export function InterviewSummary({ calibrated }: { calibrated: boolean }) {
  const session = useSyncExternalStore(
    subscribeToNothing,
    getInterviewSessionSnapshot,
    () => undefined,
  );
  if (session === undefined) return null;
  if (!session) return <LegacyInterviewSummary calibrated={calibrated} />;
  if (session.status !== "completed")
    return (
      <p>
        This interview has not been completed.{" "}
        <Link href="/start">Start an interview</Link>
      </p>
    );
  return <SessionSummary initial={session} />;
}

function SessionSummary({ initial }: { initial: InterviewSession }) {
  const [session, setSession] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const requested = useRef(false);
  const inFlight = useRef(false);
  const requestFeedback = useCallback(async () => {
    if (inFlight.current) return;
    const groups = groupTurns(session).filter(
      (g) => !session.feedback[g.parent.parentQuestionId],
    );
    if (!groups.length) return;
    inFlight.current = true;
    setLoading(true);
    setErrors({});
    try {
      const result = await getInterviewFeedback(
        session.interviewType,
        groups.map(({ parent, followups }) => ({
          question_id: parent.parentQuestionId,
          question: parent.question,
          competencies: parent.competencies,
          transcript: parent.transcript,
          followups: followups.map((t) => ({
            question: t.question,
            answer: t.transcript,
          })),
        })),
      );
      const updated = {
        ...session,
        feedback: { ...session.feedback, ...result.feedback },
      };
      saveInterviewSession(updated);
      setSession(updated);
      setErrors(result.errors);
    } catch (error) {
      setErrors({
        request:
          error instanceof Error ? error.message : "Feedback unavailable.",
      });
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, [session]);
  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    void requestFeedback();
  }, [requestFeedback]);
  const groups = groupTurns(session);
  const tracked = session.turns.flatMap((turn, i) =>
    turn.gazeTrack
      ? [
          {
            track: turn.gazeTrack,
            label: `Answer ${i + 1}${turn.kind === "followup" ? " · follow-up" : ""}`,
          },
        ]
      : [],
  );
  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-semibold">Interview complete</h1>
        <p className="mt-2 text-muted">
          {session.mode === "one-off" ? "One-off" : "Continuous"} ·{" "}
          {plural(groups.length, "question")} ·{" "}
          {plural(session.turns.length, "answer")} ·{" "}
          {formatTime(
            session.turns.reduce((sum, t) => sum + t.durationSec, 0) * 1000,
          )}
        </p>
      </header>
      {tracked.length ? (
        <EyeContactReport
          tracks={tracked.map((t) => t.track)}
          labels={tracked.map((t) => t.label)}
        />
      ) : (
        <p>Camera was not used, or no usable eye-contact data was recorded.</p>
      )}
      <p className="text-sm text-muted">
        Eye-contact statistics cover tracked answers only and may be inaccurate.
        They are practice guidance, not a measure of ability.
      </p>
      {loading && (
        <p role="status">
          Reviewing your interview… several questions may take a few minutes.
        </p>
      )}
      {Object.keys(errors).length > 0 && (
        <div role="alert">
          <p>Some feedback could not be generated. Your answers are saved.</p>
          <button
            disabled={loading}
            onClick={() => void requestFeedback()}
            className="action action-secondary mt-2"
          >
            Retry missing feedback
          </button>
        </div>
      )}
      {groups.map(({ parent, followups }, i) => (
        <section
          key={parent.id}
          className="space-y-4 rounded-2xl border border-edge bg-panel/80 p-5"
        >
          <h2 className="text-lg font-semibold">
            Question {i + 1}: {parent.question}
          </h2>
          {session.feedback[parent.parentQuestionId] && (
            <FeedbackReport
              feedback={session.feedback[parent.parentQuestionId]}
            />
          )}
          {[parent, ...followups].map((turn) => (
            <details key={turn.id} className="rounded-xl bg-panel-raised p-4">
              <summary className="cursor-pointer">
                {turn.kind === "question" ? "Original answer" : turn.question} ·{" "}
                {formatTime(turn.durationSec * 1000)}
              </summary>
              <p className="mt-3 whitespace-pre-wrap">{turn.transcript}</p>
            </details>
          ))}
          <Link
            className="link inline-block"
            href={`/interview?type=${session.interviewType}&question=${parent.parentQuestionId}&mode=${session.mode}`}
          >
            Try this question again
          </Link>
        </section>
      ))}
      <Link href="/start" className="action action-primary">
        Start another interview
      </Link>
    </div>
  );
}

function LegacyInterviewSummary({ calibrated }: { calibrated: boolean }) {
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
        <p className="mt-2 text-muted">
          Your results show up here right after you answer a question.
        </p>
        <Link href="/start" className="action action-primary mt-6 px-6">
          Start an interview
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <header>
        <p className="text-xs font-semibold tracking-[0.18em] text-sand uppercase">
          Interview complete
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">
          Nice work, you finished your{" "}
          {interviewTypeLabel(interview.interviewType).toLowerCase()} interview.
        </h1>
        <blockquote className="mt-4 border-l-2 border-accent pl-4 text-foreground/80">
          {question.text}
        </blockquote>
      </header>

      <EyeContactSection interview={interview} calibrated={calibrated} />
      <FeedbackSection interview={interview} question={question} />

      <details className="rounded-2xl bg-panel p-4 text-sm ring-1 ring-edge">
        <summary className="cursor-pointer font-semibold select-none">
          Your answer (transcript)
          <span className="ml-2 font-normal text-muted tabular-nums">
            {formatTime(interview.durationSec * 1000)}
          </span>
        </summary>
        <p className="mt-3 leading-relaxed whitespace-pre-wrap text-foreground/80">
          {interview.transcript}
        </p>
      </details>

      <div className="flex flex-wrap justify-end gap-3">
        <Link
          href={`/interview?type=${interview.interviewType}&question=${interview.questionId}`}
          className="action action-secondary"
        >
          Try this question again
        </Link>
        <Link href="/start" className="action action-primary">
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
          <p className="mt-2 text-xs text-muted">
            Eye tracking can be inaccurate depending on your setup. Camera
            position, screen size, lighting, and glasses all affect it, so treat
            these numbers as a rough guide.
            {!calibrated && (
              <>
                {" "}
                <Link href="/settings" className="link">
                  Calibrating in Settings
                </Link>{" "}
                can make it more accurate.
              </>
            )}
          </p>
        </>
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-track px-4 py-10 text-center text-muted">
          <p className="font-medium text-foreground/80">Camera was not used</p>
          <p className="text-xs text-muted">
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
      <p className="mb-4 text-sm text-muted">
        Strong behavioral answers walk through the <b>S</b>ituation, your{" "}
        <b>T</b>ask, the <b>A</b>ctions you took, and the <b>R</b>esult.
        Here&apos;s how yours lined up.
      </p>

      {state.status === "loading" && (
        <div
          className="space-y-3 rounded-2xl bg-panel p-4 ring-1 ring-edge"
          role="status"
        >
          <p className="animate-pulse text-sm text-muted">
            Reviewing your answer... this can take a minute.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {STAR_PARTS.map(({ key }) => (
              <div
                key={key}
                className="h-20 animate-pulse rounded-xl bg-panel-raised"
              />
            ))}
          </div>
        </div>
      )}

      {state.status === "error" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-red-50 p-4 text-sm text-red-800 ring-1 ring-red-200">
          <p role="alert">{state.message}</p>
          <button
            type="button"
            onClick={() => void request()}
            className="action action-secondary min-h-10 px-4"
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
              className="rounded-xl bg-panel p-4 text-sm ring-1 ring-edge"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-semibold">{label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs ring-1 ${style.className}`}
                >
                  {style.label}
                </span>
              </div>
              <p className="leading-relaxed text-foreground/80">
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
          markerClassName="text-emerald-700"
        />
        <PointList
          title="What to work on"
          points={feedback.improvements}
          marker="→"
          markerClassName="text-amber-700"
        />
      </div>

      <div className="rounded-xl bg-panel p-4 text-sm ring-1 ring-edge">
        <h3 className="mb-2 font-semibold">From your resume</h3>
        {!feedback.used_resume ? (
          <p className="text-muted">
            <Link href="/settings" className="link">
              Upload your resume in Settings
            </Link>{" "}
            to get suggestions on which of your experiences fit each question
            best.
          </p>
        ) : feedback.resume_suggestions.length === 0 ? (
          <p className="text-muted">
            Nothing on your resume looked like a clearly better fit for this
            question, so the story you picked works.
          </p>
        ) : (
          <ul className="space-y-3">
            {feedback.resume_suggestions.map((suggestion, i) => (
              <li key={i}>
                <p className="text-foreground">
                  Consider talking about{" "}
                  <span className="font-semibold">
                    {suggestion.title}
                    {suggestion.organization && `, ${suggestion.organization}`}
                  </span>
                </p>
                <p className="mt-0.5 leading-relaxed text-muted">
                  {suggestion.reason}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-xs text-muted">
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
    <div className="rounded-xl bg-panel p-4 text-sm ring-1 ring-edge">
      <h3 className="mb-2 font-semibold">{title}</h3>
      {points.length > 0 ? (
        <ul className="space-y-2">
          {points.map((point, i) => (
            <li
              key={i}
              className="flex gap-2 leading-relaxed text-foreground/80"
            >
              <span aria-hidden className={markerClassName}>
                {marker}
              </span>
              {point}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">Nothing to note here.</p>
      )}
    </div>
  );
}
