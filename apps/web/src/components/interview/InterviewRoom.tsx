"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { EyeContactReport } from "@/components/interview/EyeContactReport";
import { GazeDebugOverlay } from "@/components/interview/GazeDebugOverlay";
import { GazeDebugPanel } from "@/components/interview/GazeDebugPanel";
import { VideoTile } from "@/components/interview/VideoTile";
import { useAudioRecorder } from "@/hooks/useAudioRecorder";
import { useCamera } from "@/hooks/useCamera";
import { useGazeDebug } from "@/hooks/useGazeDebug";
import { useGazeTracker } from "@/hooks/useGazeTracker";
import { transcribeAudio } from "@/lib/api";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { interviewTypeLabel, type InterviewTypeId } from "@/lib/interviewTypes";
import { formatTime } from "@/lib/format";
import { summarizeGaze, type GazeTrack } from "@/lib/gaze/summarize";

type MessageBody =
  | {
      kind: "interviewer" | "transcript" | "error";
      text: string;
      meta?: string;
    }
  | { kind: "eye-contact"; tracks: GazeTrack[] };
type Message = MessageBody & { id: number };

// Skip the eye contact report when the camera barely ran during an answer.
const MIN_TRACKED_MS = 1000;

// The gaze debug tools are for tuning eye contact tracking; hide them in production.
const SHOW_GAZE_DEBUG = process.env.NODE_ENV === "development";

const WELCOME: Message = {
  id: 0,
  kind: "interviewer",
  text: "Hi! When you're ready, press record and answer out loud. I'll write out what you said when you stop.",
};

function formatTime(ms: number) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function InterviewRoom({
  interviewType,
}: {
  interviewType: InterviewTypeId;
}) {
export function InterviewRoom() {
  const camera = useCamera();
  const [gazeDebugOn, setGazeDebugOn] = useState(false);
  const gazeDebug = useGazeDebug(camera.stream, SHOW_GAZE_DEBUG && gazeDebugOn);
  const [messages, setMessages] = useState<Message[]>([WELCOME]);
  const [transcribing, setTranscribing] = useState(false);
  const nextId = useRef(1);
  const feedEndRef = useRef<HTMLDivElement>(null);
  // The tracker needs the recorder's state and the recorder's stop callback
  // needs the tracker, so the callback reaches the tracker through a ref.
  const finishGazeRef = useRef<() => GazeTrack | null>(() => null);

  const addMessage = useCallback((message: MessageBody) => {
    setMessages((prev) => [...prev, { ...message, id: nextId.current++ }]);
  }, []);

  const handleRecorded = useCallback(
    async (audio: Blob) => {
      const gazeTrack = finishGazeRef.current();
      setTranscribing(true);
      try {
        const result = await transcribeAudio(audio);
        addMessage({
          kind: "transcript",
          text: result.text || "(No speech detected. Try again a bit louder.)",
          meta: `${result.duration.toFixed(1)}s`,
        });
      } catch (e) {
        addMessage({
          kind: "error",
          text: e instanceof Error ? e.message : "Transcription failed.",
        });
      } finally {
        setTranscribing(false);
        if (
          gazeTrack &&
          summarizeGaze([gazeTrack]).trackedMs >= MIN_TRACKED_MS
        ) {
          addMessage({ kind: "eye-contact", tracks: [gazeTrack] });
        }
      }
    },
    [addMessage],
  );

  const recorder = useAudioRecorder(handleRecorded);
  const gaze = useGazeTracker(camera.stream, recorder.isRecording);

  useEffect(() => {
    finishGazeRef.current = gaze.finish;
  }, [gaze.finish]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, transcribing]);

  const mediaError = recorder.error ?? camera.error;

  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-950 text-zinc-100">
      <header className="flex items-center justify-between border-b border-white/10 px-4 py-3 sm:px-6">
        <Link href="/" className="text-sm font-semibold tracking-tight">
          HireVue AI
        </Link>
        {/* <span className="text-sm text-zinc-400">Practice interview</span> */}
        <div className="flex items-center gap-4">
          <span className="text-sm text-zinc-400">
            Practice interview · {interviewTypeLabel(interviewType)}{" "}
          </span>
          <SignOutButton />
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <VideoTile
              label="AI Interviewer"
              placeholder={
                <div className="flex flex-col items-center gap-3 text-zinc-400">
                  <div
                    className={`flex h-20 w-20 items-center justify-center rounded-full bg-indigo-500/20 text-2xl font-semibold text-indigo-300 ${
                      transcribing ? "animate-pulse" : ""
                    }`}
                  >
                    AI
                  </div>
                  <span className="text-sm">
                    {transcribing ? "Listening back..." : "Interviewer"}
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
                onClick={recorder.isRecording ? recorder.stop : recorder.start}
                disabled={transcribing}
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
                    {transcribing ? "Transcribing..." : "Record answer"}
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
            {messages.map((message) =>
              message.kind === "eye-contact" ? (
                <EyeContactReport key={message.id} tracks={message.tracks} />
              ) : (
                <MessageBubble key={message.id} message={message} />
              ),
            )}
            {transcribing && (
              <div className="animate-pulse text-sm text-zinc-400">
                Transcribing your answer...
              </div>
            )}
            <div ref={feedEndRef} />
          </div>
        </aside>
      </main>
    </div>
  );
}

function MessageBubble({
  message,
}: {
  message: Extract<Message, { text: string }>;
}) {
  const styles = {
    interviewer: "bg-indigo-500/10 text-indigo-100 ring-indigo-400/20",
    transcript: "bg-zinc-800 text-zinc-100 ring-white/10",
    error: "bg-red-500/10 text-red-200 ring-red-400/30",
  }[message.kind];
  const title = {
    interviewer: "Interviewer",
    transcript: "Your answer (transcript)",
    error: "Something went wrong",
  }[message.kind];

  return (
    <div className={`rounded-xl p-3 text-sm ring-1 ${styles}`}>
      <div className="mb-1 flex justify-between text-xs font-medium opacity-70">
        <span>{title}</span>
        {message.meta && <span>{message.meta}</span>}
      </div>
      <p className="leading-relaxed whitespace-pre-wrap">{message.text}</p>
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

function CameraIcon({ className }: { className?: string }) {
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
      <path d="M15 10l4.55-2.28A1 1 0 0 1 21 8.62v6.76a1 1 0 0 1-1.45.9L15 14" />
      <rect x="3" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}

function CameraOffIcon({ className }: { className?: string }) {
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
      <path d="M15 10l4.55-2.28A1 1 0 0 1 21 8.62v6.76a1 1 0 0 1-1.45.9L15 14" />
      <path d="M13 18H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h1m4 0h3a2 2 0 0 1 2 2v3" />
      <path d="M3 3l18 18" />
    </svg>
  );
}
