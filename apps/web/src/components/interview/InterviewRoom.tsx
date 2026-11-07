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
import { transcribeAudio } from "@/lib/api";
import { interviewTypeLabel, type InterviewTypeId } from "@/lib/interviewTypes";
import { saveCompletedInterview } from "@/lib/interviewSession";
import { formatTime } from "@/lib/format";
import type { GazeCenter } from "@/lib/gaze/classify";
import { summarizeGaze, type GazeTrack } from "@/lib/gaze/summarize";
import type { Question } from "@/lib/questions";

type MessageBody = { kind: "interviewer" | "error"; text: string };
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
  const [asked, setAsked] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [finished, setFinished] = useState(false);
  const nextId = useRef(0);
  const feedRef = useRef<HTMLDivElement>(null);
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
      if (!cancelled) setAsked(true);
    })();

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [script, addMessage]);

  const handleRecorded = useCallback(
    async (audio: Blob) => {
      const gazeTrack = finishGazeRef.current();
      setTranscribing(true);
      try {
        const result = await transcribeAudio(audio);
        const transcript = result.text.trim();
        if (!transcript) {
          addMessage({
            kind: "interviewer",
            text: "I didn't catch anything there. Try recording again, a bit louder.",
          });
          return;
        }

        const tracked =
          gazeTrack && summarizeGaze([gazeTrack]).trackedMs >= MIN_TRACKED_MS;
        saveCompletedInterview({
          interviewType,
          questionId: question.id,
          transcript,
          durationSec: result.duration,
          gazeTrack: showEyeContact && tracked ? gazeTrack : null,
          eyeContactEnabled: showEyeContact,
        });
        setFinished(true);
        router.push("/interview/complete");
      } catch (error) {
        addMessage({
          kind: "error",
          text:
            error instanceof Error ? error.message : "Transcription failed.",
        });
      } finally {
        setTranscribing(false);
      }
    },
    [addMessage, interviewType, question.id, router, showEyeContact],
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

  const busy = transcribing || finished;
  const recordDisabled = !asked || recorder.starting || busy;
  const recordLabel = recorder.isRecording
    ? "Stop recording"
    : finished
      ? "Wrapping up…"
      : transcribing
        ? "Transcribing…"
        : "Record answer";

  function handleRecordClick() {
    if (recordDisabled) return;
    if (recorder.isRecording) recorder.stop();
    else void recorder.start();
  }

  return (
    <>
      <AppHeader />

      <main className="mx-auto w-full max-w-6xl px-5 pt-8 pb-16 sm:px-8 sm:pt-14">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Practice interview
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">
          {interviewTypeLabel(interviewType)}
        </p>

        <div className="mt-7 grid items-start gap-5 sm:mt-9 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:gap-6">
          <section
            aria-labelledby="practice-question"
            className="min-w-0 overflow-hidden rounded-2xl border border-edge bg-panel"
          >
            <div className="border-b border-edge bg-indigo-400/5 px-5 py-6 sm:px-8 sm:py-8">
              <p className="text-xs font-semibold tracking-[0.16em] text-accent uppercase">
                Practice question
              </p>
              <h2
                id="practice-question"
                className="mt-3 max-w-[26ch] text-2xl leading-snug font-semibold tracking-tight text-pretty sm:text-3xl"
              >
                {question.text}
              </h2>
            </div>

            <div className="px-5 py-5 sm:px-8 sm:py-7">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleRecordClick}
                  aria-disabled={recordDisabled}
                  aria-describedby="recording-help"
                  className={`action min-w-40 px-4 ${recorder.isRecording ? "action-stop" : "action-primary"}`}
                >
                  <span
                    aria-hidden="true"
                    className={`size-2.5 bg-current ${recorder.isRecording ? "rounded-xs" : "rounded-full"}`}
                  />
                  {recordLabel}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!camera.starting) camera.toggle();
                  }}
                  aria-label="Camera"
                  aria-pressed={camera.isOn}
                  aria-disabled={camera.starting}
                  className="action action-secondary px-4"
                >
                  {camera.isOn ? (
                    <CameraIcon className="size-[18px]" />
                  ) : (
                    <CameraOffIcon className="size-[18px]" />
                  )}
                  {camera.starting
                    ? "Starting camera…"
                    : camera.isOn
                      ? "Camera on"
                      : "Camera off"}
                </button>
              </div>

              <p
                id="recording-help"
                className="mt-3 text-sm leading-relaxed text-muted"
              >
                {asked
                  ? "The microphone starts when you record. Camera is optional."
                  : "You can start recording after the interviewer’s introduction."}
              </p>
              <p
                role="status"
                className={
                  recorder.starting ? "mt-3 text-sm text-accent" : "sr-only"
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
              {recorder.isRecording && (
                <div className="mt-4 flex items-center gap-3 text-sm">
                  <span className="font-medium text-red-200">Recording</span>
                  <span className="font-mono tabular-nums" aria-live="off">
                    {formatTime(recorder.elapsedMs)}
                  </span>
                  <LevelMeter level={recorder.level} />
                </div>
              )}
              {recorder.error && (
                <p
                  role="alert"
                  className="mt-3 text-sm leading-relaxed text-red-200"
                >
                  {recorder.error}
                </p>
              )}
              {camera.error && (
                <p
                  role="alert"
                  className="mt-3 text-sm leading-relaxed text-red-200"
                >
                  {camera.error} You can still record with your microphone.
                </p>
              )}
              {camera.stream && (
                <div
                  className={`mt-5 ${gazeDebugOn ? "max-w-md" : "max-w-60"}`}
                >
                  <VideoTile
                    label="Camera preview"
                    stream={camera.stream}
                    mirrored
                    placeholder={null}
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
                </div>
              )}
              {SHOW_GAZE_DEBUG && (
                <button
                  type="button"
                  onClick={() => setGazeDebugOn((on) => !on)}
                  aria-pressed={gazeDebugOn}
                  className="mt-4 rounded-md px-2 py-1 text-xs font-medium text-muted hover:text-foreground aria-pressed:text-amber-300"
                >
                  Gaze debug
                </button>
              )}
            </div>
            {gazeDebugOn && (
              <GazeDebugPanel cameraOn={camera.isOn} debug={gazeDebug} />
            )}
          </section>

          <section
            aria-labelledby="interviewer-heading"
            className="min-w-0 rounded-2xl border border-edge bg-panel"
          >
            <h2
              id="interviewer-heading"
              className="border-b border-edge px-5 py-4 font-semibold sm:px-6"
            >
              Interviewer
            </h2>
            <div
              ref={feedRef}
              role="log"
              aria-labelledby="interviewer-heading"
              tabIndex={0}
              className="max-h-[26rem] space-y-3 overflow-y-auto rounded-b-2xl px-5 py-5 sm:px-6"
            >
              {messages.length === 0 && !typing && (
                <p className="text-sm text-muted">
                  The interviewer will be ready in a moment.
                </p>
              )}
              {messages.map((message) => (
                <MessageBubble key={message.id} message={message} />
              ))}
              {typing && <TypingBubble />}
              {busy && (
                <p className="text-sm text-muted">
                  {finished
                    ? "Your answer is ready. Opening your results…"
                    : "Transcribing your answer…"}
                </p>
              )}
            </div>
          </section>
        </div>
      </main>
    </>
  );
}

function MessageBubble({ message }: { message: Message }) {
  const styles = {
    interviewer: "bg-indigo-500/10 text-indigo-100 ring-indigo-400/20",
    error: "bg-red-500/10 text-red-200 ring-red-400/30",
  }[message.kind];
  const title = {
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

function LevelMeter({ level }: { level: number }) {
  return (
    <div className="flex h-4 items-center gap-1" aria-hidden="true">
      {Array.from({ length: 12 }, (_, index) => (
        <span
          key={index}
          className={`w-1 rounded-full ${index / 12 < level ? "bg-red-200" : "bg-zinc-600"}`}
          style={{ height: `${8 + ((index * 5) % 9)}px` }}
        />
      ))}
    </div>
  );
}
