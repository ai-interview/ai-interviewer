"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AppHeader } from "@/components/AppHeader";
import { GazeDebugOverlay } from "@/components/interview/GazeDebugOverlay";
import { GazeDebugPanel } from "@/components/interview/GazeDebugPanel";
import { CameraIcon, CameraOffIcon } from "@/components/interview/icons";
import { VideoTile } from "@/components/interview/VideoTile";
import { useAudioRecorder } from "@/hooks/useAudioRecorder";
import { useCamera } from "@/hooks/useCamera";
import { useGazeDebug } from "@/hooks/useGazeDebug";
import { useGazeTracker } from "@/hooks/useGazeTracker";
import { transcribeAudio, getFollowUp } from "@/lib/api";
import { interviewTypeLabel, type InterviewTypeId } from "@/lib/interviewTypes";
import {
  saveInterviewSession,
  type InterviewSession,
  type InterviewTurn,
} from "@/lib/interviewSession";
import { initialFlow, interviewReducer, type Event } from "@/lib/interviewFlow";
import { formatTime } from "@/lib/format";
import type { GazeCenter } from "@/lib/gaze/classify";
import { summarizeGaze, type GazeTrack } from "@/lib/gaze/summarize";
import { nextQuestion, questionsFor, type Question } from "@/lib/questions";

type MessageBody = {
  kind: "interviewer" | "error" | "candidate";
  text: string;
};
type Message = MessageBody & { id: number };

// Skip the eye contact report when the camera barely ran during an answer.
const MIN_TRACKED_MS = 1000;

// The gaze debug tools are for tuning eye contact tracking; hide them in production.
const SHOW_GAZE_DEBUG = process.env.NODE_ENV === "development";

// Pacing for the interviewer's intro, so it reads like someone typing.
const FIRST_MESSAGE_DELAY_MS = 500;
const PAUSE_BETWEEN_MESSAGES_MS = 600;

/** Longer messages take longer to "type", within limits. */
function typingMs(text: string) {
  return Math.min(2400, Math.max(900, 400 + text.length * 18));
}

function introScript(
  displayName: string | null,
  interviewType: InterviewTypeId,
  question: Question,
) {
  const label = interviewTypeLabel(interviewType).toLowerCase();
  return [
    `Hi ${displayName ?? "there"}, my name is AI Interviewer. You've chosen a ${label} interview.`,
    "Let's keep things straightforward: I'll ask you a question, and you just hit record to answer. Press stop when you're done.",
    question.text,
  ];
}

export function InterviewRoom({
  interviewType,
  question,
  displayName,
  cameraOnStart,
  showEyeContact,
  gazeCenter,
}: {
  interviewType: InterviewTypeId;
  question: Question;
  displayName: string | null;
  cameraOnStart: boolean;
  showEyeContact: boolean;
  /** The user's eye contact calibration; the defaults apply without one. */
  gazeCenter?: GazeCenter;
}) {
  const router = useRouter();
  const camera = useCamera(cameraOnStart);
  const [gazeDebugOn, setGazeDebugOn] = useState(false);
  const gazeDebug = useGazeDebug(camera.stream, SHOW_GAZE_DEBUG && gazeDebugOn);
  const [messages, setMessages] = useState<Message[]>([]);
  const [typing, setTyping] = useState(false);
  // Recording unlocks once the interviewer has asked the question.
  const [flow, setFlow] = useState(initialFlow);
  const flowRef = useRef(initialFlow);
  const send = useCallback((event: Event) => {
    flowRef.current = interviewReducer(flowRef.current, event);
    setFlow(flowRef.current);
  }, []);
  const [askedIds, setAskedIds] = useState([question.id]);
  const [answerCount, setAnswerCount] = useState(0);
  const session = useRef<InterviewSession | null>(null);
  const [parent, setParent] = useState(question);
  const current = useRef({
    text: question.text,
    kind: "question" as InterviewTurn["kind"],
  });
  const request = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const [followupError, setFollowupError] = useState(false);
  const asked = flow.phase === "awaiting_answer" || flow.phase === "recording";
  const transcribing = flow.phase === "transcribing";
  const finished = flow.phase === "wrapping_up";
  const ensureSession = useCallback(() => {
    if (!session.current)
      session.current = {
        version: 2,
        id: crypto.randomUUID(),
        interviewType,
        status: "active",
        askedQuestionIds: [question.id],
        turns: [],
        eyeContactEnabled: showEyeContact,
        feedback: {},
      };
    return session.current;
  }, [interviewType, question.id, showEyeContact]);
  const complete = useCallback(() => {
    const value = ensureSession();
    if (!value.turns.length) return;
    request.current?.abort();
    value.status = "completed";
    if (!saveInterviewSession(value)) {
      value.status = "active";
      flowRef.current = {
        ...flowRef.current,
        phase: "choosing_next",
        ending: false,
      };
      setFlow(flowRef.current);
      window.alert(
        "Your browser could not save the interview. Free up session storage and try again.",
      );
      return;
    }
    send({ type: "finish" });
    router.push("/interview/complete");
  }, [ensureSession, router, send]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current?.abort();
    };
  }, []);
  const nextId = useRef(0);
  const feedEndRef = useRef<HTMLDivElement>(null);
  // The tracker needs the recorder's state and the recorder's stop callback
  // needs the tracker, so the callback reaches the tracker through a ref.
  const finishGazeRef = useRef<() => GazeTrack | null>(() => null);

  const addMessage = useCallback((message: MessageBody) => {
    setMessages((prev) => [...prev, { ...message, id: nextId.current++ }]);
  }, []);

  const script = useMemo(
    () => introScript(displayName, interviewType, question),
    [displayName, interviewType, question],
  );

  useEffect(() => {
    let cancelled = false;
    const timers: number[] = [];
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        timers.push(window.setTimeout(resolve, ms));
      });

    (async () => {
      await wait(FIRST_MESSAGE_DELAY_MS);
      for (const text of script) {
        if (cancelled) return;
        setTyping(true);
        await wait(typingMs(text));
        if (cancelled) return;
        setTyping(false);
        addMessage({ kind: "interviewer", text });
        await wait(PAUSE_BETWEEN_MESSAGES_MS);
      }
      if (!cancelled) {
        send({ type: "intro_done" });
        send({ type: "asked" });
      }
    })();

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [script, addMessage, send]);

  const analyze = useCallback(
    async (generate: boolean) => {
      const value = ensureSession();
      const turns = value.turns.filter((t) => t.parentQuestionId === parent.id);
      const latest = turns.at(-1);
      if (!latest) return;
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      const requestId = flowRef.current.requestId;
      setFollowupError(false);
      try {
        const result = await getFollowUp(
          {
            interview_type: interviewType,
            question: parent.text,
            latest_question: latest.question,
            transcript: latest.transcript,
            competencies: parent.competencies,
            history: turns
              .slice(0, -1)
              .map((t) => ({ question: t.question, answer: t.transcript })),
            excluded_questions: questionsFor(interviewType).map((q) => q.text),
            followup_index: Math.min(2, flowRef.current.followups + 1),
            generate_followup: generate,
          },
          controller.signal,
        );
        if (
          !mounted.current ||
          controller.signal.aborted ||
          flowRef.current.requestId !== requestId
        )
          return;
        if (result.source === "fallback") {
          addMessage({
            kind: "interviewer",
            text: "Personalized analysis is unavailable right now. We'll continue with a practice prompt.",
          });
        }
        latest.star = result.star;
        saveInterviewSession(value);
        const text = generate ? result.followup : null;
        send({ type: "analyzed", requestId, hasFollowup: Boolean(text) });
        if (text) {
          current.current = { text, kind: "followup" };
          addMessage({ kind: "interviewer", text });
          send({ type: "asked" });
        }
      } catch (error) {
        if (
          !mounted.current ||
          controller.signal.aborted ||
          flowRef.current.requestId !== requestId
        )
          return;
        setFollowupError(true);
        addMessage({
          kind: "error",
          text:
            error instanceof Error
              ? error.message
              : "Couldn't analyze this answer. Retry or continue.",
        });
        send({ type: "failed", requestId });
      }
    },
    [ensureSession, parent, interviewType, send, addMessage],
  );

  const handleRecorded = useCallback(
    async (audio: Blob) => {
      const gazeTrack = finishGazeRef.current();
      send({ type: "stop" });
      const requestId = flowRef.current.requestId;
      try {
        const result = await transcribeAudio(audio);
        if (!mounted.current || flowRef.current.requestId !== requestId) return;
        const transcript = result.text.trim();
        if (!transcript) {
          addMessage({
            kind: "interviewer",
            text: "I didn't catch anything. Please record your answer again.",
          });
          send({ type: "transcribed", requestId, empty: true });
          return;
        }
        const value = ensureSession();
        const tracked =
          gazeTrack && summarizeGaze([gazeTrack]).trackedMs >= MIN_TRACKED_MS;
        value.turns.push({
          id: crypto.randomUUID(),
          kind: current.current.kind,
          parentQuestionId: parent.id,
          question: current.current.text,
          competencies: parent.competencies,
          transcript,
          durationSec: result.duration,
          gazeTrack: showEyeContact && tracked ? gazeTrack : null,
          star: null,
        });
        setAnswerCount(value.turns.length);
        saveInterviewSession(value);
        addMessage({ kind: "candidate", text: transcript });
        const ending = flowRef.current.ending;
        send({ type: "transcribed", requestId });
        if (ending) complete();
        else await analyze(current.current.kind === "question");
      } catch (error) {
        if (!mounted.current) return;
        addMessage({
          kind: "error",
          text:
            error instanceof Error ? error.message : "Transcription failed.",
        });
        send({ type: "failed", requestId });
      }
    },
    [
      send,
      ensureSession,
      parent,
      showEyeContact,
      addMessage,
      complete,
      analyze,
    ],
  );

  const recorder = useAudioRecorder(handleRecorded);
  const gaze = useGazeTracker(
    camera.stream,
    showEyeContact && recorder.isRecording,
    gazeCenter,
  );

  useEffect(() => {
    finishGazeRef.current = gaze.finish;
  }, [gaze.finish]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, typing, transcribing, finished]);

  const busy = transcribing || finished || flow.phase === "analyzing";
  const upcoming = nextQuestion(interviewType, askedIds);
  const mediaError = recorder.error ?? camera.error;

  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-950 text-zinc-100">
      <AppHeader>
        <span className="hidden text-sm text-zinc-400 sm:inline">
          Practice interview · {interviewTypeLabel(interviewType)}
        </span>
      </AppHeader>

      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <VideoTile
              label="AI Interviewer"
              placeholder={
                <div className="flex flex-col items-center gap-3 text-zinc-400">
                  <div
                    className={`flex h-20 w-20 items-center justify-center rounded-full bg-indigo-500/20 text-2xl font-semibold text-indigo-300 ${
                      typing || busy ? "animate-pulse" : ""
                    }`}
                  >
                    AI
                  </div>
                  <span className="text-sm">
                    {typing
                      ? "Typing..."
                      : busy
                        ? "Listening back..."
                        : "Interviewer"}
                  </span>
                </div>
              }
            />
            <VideoTile
              label="You"
              stream={camera.stream}
              mirrored
              overlay={
                gazeDebugOn && (
                  <GazeDebugOverlay
                    frame={
                      gazeDebug.tracking.status === "running"
                        ? gazeDebug.tracking.frame
                        : null
                    }
                    mirrored
                  />
                )
              }
              placeholder={
                <div className="flex flex-col items-center gap-3 text-zinc-400">
                  <CameraOffIcon className="h-10 w-10" />
                  <span className="text-sm">
                    {camera.starting ? "Starting camera..." : "Camera is off"}
                  </span>
                </div>
              }
              badge={
                recorder.isRecording && (
                  <span className="flex items-center gap-2 rounded-md bg-red-600/90 px-2 py-1 text-xs font-semibold text-white">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                    REC {formatTime(recorder.elapsedMs)}
                  </span>
                )
              }
            />
          </div>

          <div className="flex flex-col items-center gap-3 rounded-2xl bg-zinc-900 p-4 ring-1 ring-white/10">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={camera.toggle}
                disabled={camera.starting}
                aria-pressed={camera.isOn}
                aria-label={camera.isOn ? "Turn camera off" : "Turn camera on"}
                className={`flex h-12 w-12 items-center justify-center rounded-full transition disabled:opacity-50 ${
                  camera.isOn
                    ? "bg-zinc-700 hover:bg-zinc-600"
                    : "bg-red-600/20 text-red-300 hover:bg-red-600/30"
                }`}
              >
                {camera.isOn ? (
                  <CameraIcon className="h-5 w-5" />
                ) : (
                  <CameraOffIcon className="h-5 w-5" />
                )}
              </button>

              <button
                type="button"
                onClick={async () => {
                  if (recorder.isRecording) recorder.stop();
                  else if (await recorder.start()) send({ type: "record" });
                }}
                disabled={!asked || busy || recorder.starting}
                className={`flex h-12 items-center gap-2 rounded-full px-6 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  recorder.isRecording
                    ? "bg-zinc-100 text-zinc-900 hover:bg-white"
                    : "bg-red-600 text-white hover:bg-red-500"
                }`}
              >
                {recorder.isRecording ? (
                  <>
                    <span className="h-3 w-3 rounded-sm bg-red-600" />
                    Stop recording
                  </>
                ) : (
                  <>
                    <span className="h-3 w-3 rounded-full bg-white" />
                    {finished
                      ? "Wrapping up..."
                      : transcribing
                        ? "Transcribing..."
                        : "Record answer"}
                  </>
                )}
              </button>

              {SHOW_GAZE_DEBUG && (
                <button
                  type="button"
                  onClick={() => setGazeDebugOn((on) => !on)}
                  aria-pressed={gazeDebugOn}
                  className={`h-12 rounded-full px-4 text-xs font-semibold transition ${
                    gazeDebugOn
                      ? "bg-amber-400 text-zinc-900 hover:bg-amber-300"
                      : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                  }`}
                >
                  Gaze debug
                </button>
              )}
            </div>

            <p className="text-sm text-zinc-400">
              Question {askedIds.length}
              {flow.followups > 0 ? ` · Follow-up ${flow.followups} of 2` : ""}
            </p>
            <div className="flex flex-wrap gap-3">
              {flow.phase === "choosing_next" && (
                <>
                  {upcoming ? (
                    <button
                      className="rounded-full bg-indigo-600 px-4 py-2"
                      onClick={() => {
                        const value = ensureSession();
                        value.askedQuestionIds.push(upcoming.id);
                        setAskedIds([...value.askedQuestionIds]);
                        setParent(upcoming);
                        current.current = {
                          text: upcoming.text,
                          kind: "question",
                        };
                        setFollowupError(false);
                        send({ type: "next" });
                        addMessage({
                          kind: "interviewer",
                          text: upcoming.text,
                        });
                        send({ type: "asked" });
                      }}
                    >
                      Next question
                    </button>
                  ) : (
                    <span>No more questions in this bank.</span>
                  )}
                  {flow.followups < 2 && (
                    <button
                      className="rounded-full bg-zinc-700 px-4 py-2"
                      onClick={() => {
                        send({ type: "another_followup" });
                        void analyze(true);
                      }}
                    >
                      {followupError
                        ? "Retry follow-up"
                        : "Ask another follow-up"}
                    </button>
                  )}
                </>
              )}
              <button
                className="rounded-full bg-zinc-700 px-4 py-2 disabled:opacity-50"
                disabled={
                  finished ||
                  recorder.starting ||
                  (!answerCount && !recorder.isRecording && !transcribing)
                }
                onClick={() => {
                  if (recorder.isRecording) {
                    send({ type: "finish" });
                    recorder.stop();
                  } else if (transcribing) send({ type: "finish" });
                  else complete();
                }}
              >
                Complete interview
              </button>
            </div>

            <LevelMeter active={recorder.isRecording} level={recorder.level} />

            {mediaError && (
              <p className="text-sm text-red-400" role="alert">
                {mediaError}
              </p>
            )}
          </div>

          {gazeDebugOn && (
            <GazeDebugPanel cameraOn={camera.isOn} debug={gazeDebug} />
          )}
        </section>

        <aside className="flex min-h-80 flex-col rounded-2xl bg-zinc-900 ring-1 ring-white/10 lg:max-h-[calc(100vh-7rem)]">
          <h2 className="border-b border-white/10 px-4 py-3 text-sm font-semibold">
            Interviewer
          </h2>
          <div
            className="flex-1 space-y-3 overflow-y-auto p-4"
            aria-live="polite"
          >
            {messages.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))}
            {(typing || flow.phase === "analyzing") && <TypingBubble />}
            {busy && (
              <div className="animate-pulse text-sm text-zinc-400">
                {finished
                  ? "Thanks! Wrapping up your interview..."
                  : flow.phase === "analyzing"
                    ? "Thinking about your answer..."
                    : "Transcribing your answer..."}
              </div>
            )}
            <div ref={feedEndRef} />
          </div>
        </aside>
      </main>
    </div>
  );
}

function MessageBubble({ message }: { message: Message }) {
  const styles = {
    candidate: "bg-zinc-700 text-zinc-100 ring-white/10",
    interviewer: "bg-indigo-500/10 text-indigo-100 ring-indigo-400/20",
    error: "bg-red-500/10 text-red-200 ring-red-400/30",
  }[message.kind];
  const title = {
    candidate: "You",
    interviewer: "AI Interviewer",
    error: "Something went wrong",
  }[message.kind];

  return (
    <div className={`rounded-xl p-3 text-sm ring-1 ${styles}`}>
      <div className="mb-1 text-xs font-medium opacity-70">{title}</div>
      <p className="leading-relaxed whitespace-pre-wrap">{message.text}</p>
    </div>
  );
}

/** Three bouncing dots, like a texting app shows while the other side types. */
function TypingBubble() {
  return (
    <div
      className="flex w-fit items-center gap-1 rounded-xl bg-indigo-500/10 px-4 py-3 ring-1 ring-indigo-400/20"
      role="status"
      aria-label="AI Interviewer is typing"
    >
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="h-2 w-2 rounded-full bg-indigo-300 motion-safe:animate-bounce"
          style={{ animationDelay: `${delay}ms` }}
          aria-hidden
        />
      ))}
    </div>
  );
}

function LevelMeter({ active, level }: { active: boolean; level: number }) {
  const bars = 24;
  return (
    <div className="flex h-6 items-end gap-1" aria-hidden>
      {Array.from({ length: bars }, (_, i) => {
        const lit = active && i / bars < level;
        return (
          <span
            key={i}
            className={`w-1.5 rounded-full transition-all duration-75 ${
              lit ? "bg-red-500" : "bg-zinc-700"
            }`}
            style={{ height: `${30 + ((i * 37) % 70)}%` }}
          />
        );
      })}
    </div>
  );
}
