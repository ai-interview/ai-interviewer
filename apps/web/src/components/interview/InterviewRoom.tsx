"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AppHeader } from "@/components/AppHeader";
import { GazeDebugOverlay } from "@/components/interview/GazeDebugOverlay";
import { GazeDebugPanel } from "@/components/interview/GazeDebugPanel";
import { VideoTile } from "@/components/interview/VideoTile";
import { useAudioRecorder } from "@/hooks/useAudioRecorder";
import { useCamera } from "@/hooks/useCamera";
import { useDimCamera } from "@/hooks/useDimCamera";
import { useGazeDebug } from "@/hooks/useGazeDebug";
import { useGazeTracker } from "@/hooks/useGazeTracker";
import { transcribeAudio, getFollowUp } from "@/lib/api";
import {
  interviewTypeLabel,
  type InterviewMode,
  type InterviewTypeId,
} from "@/lib/interviewTypes";
import {
  saveInterviewSession,
  type InterviewSession,
  type InterviewTurn,
} from "@/lib/interviewSession";
import { createFlow, interviewReducer, type Event } from "@/lib/interviewFlow";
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

// The interviewer goes by a person's name but always introduces itself as an AI.
const INTERVIEWER_NAME = "Maya";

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
  mode: InterviewMode,
  question: Question,
) {
  const label = interviewTypeLabel(interviewType).toLowerCase();
  return [
    `Hi ${displayName ?? "there"}, I'm ${INTERVIEWER_NAME}, your AI interviewer. You've chosen a ${label} interview.`,
    mode === "one-off"
      ? "I'll ask you one question. Hit record to answer and press stop when you're done, and I'll take you straight to your feedback."
      : "Let's keep things straightforward: I'll ask you a question, and you just hit record to answer. Press stop when you're done.",
    question.text,
  ];
}

export function InterviewRoom({
  interviewType,
  mode,
  question,
  displayName,
  cameraOnStart,
  showEyeContact,
  gazeCenter,
}: {
  interviewType: InterviewTypeId;
  mode: InterviewMode;
  question: Question;
  displayName: string | null;
  cameraOnStart: boolean;
  showEyeContact: boolean;
  /** The user's eye contact calibration; the defaults apply without one. */
  gazeCenter?: GazeCenter;
}) {
  const router = useRouter();
  const camera = useCamera(cameraOnStart);
  const [dimCamera, toggleDimCamera] = useDimCamera();
  const [gazeDebugOn, setGazeDebugOn] = useState(false);
  const gazeDebug = useGazeDebug(camera.stream, SHOW_GAZE_DEBUG && gazeDebugOn);
  const [messages, setMessages] = useState<Message[]>([]);
  const [typing, setTyping] = useState(false);
  // Recording unlocks once the interviewer has asked the question.
  const [flow, setFlow] = useState(() => createFlow(mode));
  const flowRef = useRef(flow);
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
        mode,
        status: "active",
        askedQuestionIds: [question.id],
        turns: [],
        eyeContactEnabled: showEyeContact,
        feedback: {},
      };
    return session.current;
  }, [interviewType, mode, question.id, showEyeContact]);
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
  const feedRef = useRef<HTMLDivElement>(null);
  // The tracker needs the recorder's state and the recorder's stop callback
  // needs the tracker, so the callback reaches the tracker through a ref.
  const finishGazeRef = useRef<() => GazeTrack | null>(() => null);

  const addMessage = useCallback((message: MessageBody) => {
    setMessages((prev) => [...prev, { ...message, id: nextId.current++ }]);
  }, []);

  const script = useMemo(
    () => introScript(displayName, interviewType, mode, question),
    [displayName, interviewType, mode, question],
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
        const ending = flowRef.current.ending || mode === "one-off";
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
      mode,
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
    const feed = feedRef.current;
    if (feed) feed.scrollTop = feed.scrollHeight;
  }, [messages, typing, transcribing, finished]);

  const oneOff = mode === "one-off";
  const busy = transcribing || finished || flow.phase === "analyzing";
  const upcoming = nextQuestion(interviewType, askedIds);
  const recordDisabled = !asked || recorder.starting || busy;
  const recordLabel = recorder.isRecording
    ? "Stop recording"
    : finished
      ? "Wrapping up…"
      : transcribing
        ? "Transcribing…"
        : "Record answer";

  async function handleRecordClick() {
    if (recordDisabled) return;
    if (recorder.isRecording) recorder.stop();
    else if (await recorder.start()) send({ type: "record" });
  }

  return (
    // On wide screens the page fits the window: the camera and chat flex to
    // fill whatever height the header and question leave them.
    <div className="flex flex-col lg:h-dvh">
      <AppHeader />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pt-6 pb-10 sm:px-8 lg:min-h-0 lg:overflow-y-auto lg:pt-5 lg:pb-6">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Practice interview
          </h1>
          <p className="text-sm text-muted">
            {interviewTypeLabel(interviewType)}
            {oneOff && " · One-off"}
          </p>
        </div>

        {/* Your camera beside the interviewer, up top near the real webcam. */}
        <div className="mt-4 grid gap-4 lg:min-h-[18rem] lg:flex-1 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-5">
          <section
            aria-label="Your camera"
            className="flex min-w-0 flex-col gap-3 rounded-3xl bg-ink p-3 text-white sm:p-4"
          >
            <VideoTile
              label="You"
              className="lg:aspect-auto lg:min-h-0 lg:flex-1"
              stream={camera.stream}
              mirrored
              dimmed={dimCamera}
              placeholder={
                <p className="max-w-[28ch] px-6 text-center text-sm leading-relaxed text-white/70">
                  {camera.starting
                    ? "Starting your camera…"
                    : showEyeContact
                      ? "Your camera is off. Turn it on to see your eye contact afterward."
                      : "Your camera is off. It's optional."}
                </p>
              }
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
            />
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <button
                type="button"
                onClick={() => {
                  if (!camera.starting) camera.toggle();
                }}
                aria-label="Camera"
                aria-pressed={camera.isOn}
                aria-disabled={camera.starting}
                className="inline-flex min-h-9 items-center gap-2 rounded-full bg-white/10 px-3.5 text-sm font-medium hover:bg-white/15 motion-safe:transition motion-safe:active:scale-[0.97]"
              >
                <span
                  aria-hidden="true"
                  className={`size-2 rounded-full transition-colors ${camera.isOn ? "bg-emerald-400" : "bg-white/40"}`}
                />
                {camera.starting
                  ? "Starting camera…"
                  : camera.isOn
                    ? "Camera on"
                    : "Camera off"}
              </button>
              {SHOW_GAZE_DEBUG && (
                <button
                  type="button"
                  onClick={() => setGazeDebugOn((on) => !on)}
                  aria-pressed={gazeDebugOn}
                  className="rounded-md px-2 py-1 text-xs font-medium text-white/60 hover:text-white aria-pressed:text-amber-300"
                >
                  Gaze debug
                </button>
              )}
              <button
                type="button"
                role="switch"
                aria-checked={dimCamera}
                disabled={!camera.stream}
                onClick={() => toggleDimCamera()}
                className="inline-flex items-center gap-2.5 rounded-full text-sm text-white/80 disabled:opacity-40"
              >
                <span
                  aria-hidden="true"
                  className={`relative h-6 w-11 shrink-0 rounded-full transition ${dimCamera ? "bg-accent" : "bg-white/20"}`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition ${dimCamera ? "translate-x-5" : ""}`}
                  />
                </span>
                Dim view
              </button>
            </div>
            {camera.error && (
              <p role="alert" className="text-sm leading-relaxed text-red-300">
                {camera.error} You can still record with your microphone.
              </p>
            )}
          </section>
          <div className="relative min-w-0">
            <section
              aria-labelledby="interviewer-heading"
              className="flex min-w-0 flex-col rounded-3xl border border-edge bg-panel lg:absolute lg:inset-0"
            >
              <h2
                id="interviewer-heading"
                className="border-b border-edge px-5 py-3 font-semibold sm:px-6"
              >
                Interviewer
              </h2>
              <div
                ref={feedRef}
                role="log"
                aria-labelledby="interviewer-heading"
                tabIndex={0}
                className="max-h-[26rem] flex-1 overflow-y-auto rounded-b-3xl px-5 py-4 sm:px-6 lg:max-h-none"
              >
                {messages.length === 0 && !typing && (
                  <p className="text-sm text-muted">
                    {INTERVIEWER_NAME} will be ready in a moment.
                  </p>
                )}
                {messages.map((message, index) => (
                  <MessageBubble
                    key={message.id}
                    message={message}
                    first={messages[index - 1]?.kind !== message.kind}
                  />
                ))}
                {(typing || flow.phase === "analyzing") && (
                  <TypingBubble
                    continues={messages.at(-1)?.kind === "interviewer"}
                  />
                )}
                {busy && (
                  <p className="mt-3 text-sm text-muted">
                    {finished
                      ? "Your answer is ready. Opening your results…"
                      : flow.phase === "analyzing"
                        ? "Thinking about your answer…"
                        : "Transcribing your answer…"}
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>

        <section
          aria-labelledby="practice-question"
          className="mt-4 shrink-0 rounded-3xl bg-ink p-5 text-white sm:px-7 sm:py-6 lg:mt-5"
        >
          <p className="text-xs font-semibold tracking-[0.16em] text-sand-light uppercase">
            {oneOff ? "Practice question" : `Question ${askedIds.length}`}
            {flow.followups > 0 && ` · Follow-up ${flow.followups} of 2`}
          </p>
          <h2
            id="practice-question"
            className="mt-2 max-w-[48ch] text-xl leading-snug font-semibold tracking-tight text-pretty sm:text-2xl"
          >
            {parent.text}
          </h2>

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
            <button
              type="button"
              onClick={handleRecordClick}
              aria-disabled={recordDisabled}
              aria-describedby="recording-help"
              className={`action min-w-40 px-5 aria-disabled:bg-white/10 aria-disabled:text-white/50 ${recorder.isRecording ? "action-stop" : "action-primary"}`}
            >
              <span
                aria-hidden="true"
                className={`size-2.5 bg-current ${recorder.isRecording ? "rounded-xs" : "rounded-full"}`}
              />
              {recordLabel}
            </button>
            {recorder.isRecording && (
              <div className="flex items-center gap-3 text-sm">
                <span className="font-medium text-red-300">Recording</span>
                <span className="font-mono tabular-nums" aria-live="off">
                  {formatTime(recorder.elapsedMs)}
                </span>
                <LevelMeter level={recorder.level} />
              </div>
            )}
            <div className="flex flex-wrap gap-3 sm:ml-auto">
              {flow.phase === "choosing_next" && !oneOff && (
                <>
                  {upcoming ? (
                    <button
                      className="action action-primary px-4"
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
                    <span className="text-sm text-white/60">
                      No more questions in this bank.
                    </span>
                  )}
                  {flow.followups < 2 && (
                    <button
                      className="action bg-white/10 px-4 text-white hover:bg-white/15"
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
              {/* A one-off interview completes itself once the answer is
              transcribed; the button is only a retry if saving failed. */}
              {(!oneOff || flow.phase === "choosing_next") && (
                <button
                  className="action bg-white/10 px-4 text-white hover:bg-white/15 disabled:opacity-50"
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
              )}
            </div>
          </div>
          <p
            id="recording-help"
            className="mt-3 max-w-[48ch] text-sm leading-relaxed text-white/60"
          >
            {asked
              ? oneOff
                ? "The microphone starts when you record. Press stop when you're done to see your feedback."
                : "The microphone starts when you record. Camera is optional."
              : flow.phase === "choosing_next"
                ? oneOff
                  ? "Your answer is saved. Complete your interview to see your feedback."
                  : "Choose the next question, ask a follow-up, or complete your interview."
                : "Recording unlocks after the interviewer finishes asking."}
          </p>
          <p
            role="status"
            className={
              recorder.starting ? "mt-3 text-sm text-sand-light" : "sr-only"
            }
          >
            {recorder.starting
              ? "Allow microphone access in your browser to start."
              : recorder.isRecording
                ? "Microphone is recording."
                : asked && !busy
                  ? "Ready to record."
                  : ""}
          </p>
          {recorder.error && (
            <p
              role="alert"
              className="mt-3 text-sm leading-relaxed text-red-300"
            >
              {recorder.error}
            </p>
          )}
        </section>

        {gazeDebugOn && (
          <section
            aria-label="Gaze debug"
            className="mt-4 shrink-0 overflow-hidden rounded-2xl border border-edge bg-panel"
          >
            <GazeDebugPanel cameraOn={camera.isOn} debug={gazeDebug} />
          </section>
        )}
      </main>
    </div>
  );
}

/**
 * Messages in a row from the same sender bunch together like a texting app:
 * one name above the run, tight spacing, and squared-off corners where the
 * bubbles meet.
 */
function MessageBubble({
  message,
  first,
}: {
  message: Message;
  /** Starts a run of messages from this sender. */
  first: boolean;
}) {
  const mine = message.kind === "candidate";
  const styles = {
    candidate: "bg-accent text-white",
    interviewer: "bg-panel-raised text-foreground",
    error: "bg-red-50 text-red-800 ring-1 ring-red-200",
  }[message.kind];
  const corners = mine
    ? `rounded-br-md ${first ? "" : "rounded-tr-md"}`
    : `rounded-bl-md ${first ? "" : "rounded-tl-md"}`;
  const title = {
    candidate: "You",
    interviewer: INTERVIEWER_NAME,
    error: "Something went wrong",
  }[message.kind];

  return (
    <div
      className={`flex flex-col ${mine ? "items-end" : "items-start"} ${first ? "mt-3 first:mt-0" : "mt-1"}`}
    >
      {first && (
        <div className="mb-1 px-1 text-xs font-medium text-muted">{title}</div>
      )}
      <p
        className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${styles} ${corners}`}
      >
        {message.text}
      </p>
    </div>
  );
}

/** Three bouncing dots, like a texting app shows while the other side types. */
function TypingBubble({ continues }: { continues: boolean }) {
  return (
    <div
      className={`flex w-fit items-center gap-1 rounded-2xl rounded-bl-md bg-panel-raised px-4 py-3 ${continues ? "mt-1 rounded-tl-md" : "mt-3 first:mt-0"}`}
      role="status"
      aria-label={`${INTERVIEWER_NAME} is typing`}
    >
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="h-2 w-2 rounded-full bg-muted motion-safe:animate-bounce"
          style={{ animationDelay: `${delay}ms` }}
          aria-hidden
        />
      ))}
    </div>
  );
}

function LevelMeter({ level }: { level: number }) {
  return (
    <div className="flex h-4 items-center gap-1" aria-hidden="true">
      {Array.from({ length: 12 }, (_, index) => (
        <span
          key={index}
          className={`w-1 rounded-full ${index / 12 < level ? "bg-red-400" : "bg-white/20"}`}
          style={{ height: `${8 + ((index * 5) % 9)}px` }}
        />
      ))}
    </div>
  );
}
