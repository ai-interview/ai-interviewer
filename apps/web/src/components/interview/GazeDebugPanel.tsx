"use client";

import {
  CAPTURE_LABELS,
  type CaptureLabel,
  type CaptureSample,
  type useGazeDebug,
} from "@/hooks/useGazeDebug";
import type { GazeState } from "@/lib/gaze/classify";
import { BLINK_THRESHOLD } from "@/lib/gaze/config";

const LABEL_TEXT: Record<CaptureLabel, { button: string; prompt: string }> = {
  camera: {
    button: "Look at camera",
    prompt: "look straight into the camera lens",
  },
  screen: {
    button: "Look at screen",
    prompt: "look at the AI Interviewer tile on screen",
  },
  away: {
    button: "Look away",
    prompt: "look around: notes, the window, the keyboard",
  },
};

const STATE_STYLES: Record<GazeState, string> = {
  camera: "bg-emerald-500/20 text-emerald-300 ring-emerald-400/40",
  screen: "bg-sky-500/20 text-sky-300 ring-sky-400/40",
  away: "bg-rose-500/20 text-rose-300 ring-rose-400/40",
  no_face: "bg-zinc-700/50 text-zinc-300 ring-white/10",
};

const STATE_TEXT: Record<GazeState, string> = {
  camera: "Camera",
  screen: "Screen",
  away: "Away",
  no_face: "No face",
};

function fmt(value: number, digits: number) {
  return `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(digits)}`;
}

function meanAndSd(values: number[]) {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const variance =
    values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return { mean, sd: Math.sqrt(variance) };
}

function downloadJson(samples: CaptureSample[]) {
  const blob = new Blob(
    [
      JSON.stringify(
        { capturedAt: new Date().toISOString(), samples },
        null,
        2,
      ),
    ],
    { type: "application/json" },
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `gaze-samples-${Date.now()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

/** Dev-only readout of live gaze tracking, plus labelled sample capture. */
export function GazeDebugPanel({
  cameraOn,
  debug,
}: {
  cameraOn: boolean;
  debug: ReturnType<typeof useGazeDebug>;
}) {
  const { tracking, live, capture, samples, startCapture, clearSamples } =
    debug;
  const frame = tracking.status === "running" ? tracking.frame : null;
  const features = frame?.features;

  return (
    <div className="space-y-4 rounded-2xl bg-zinc-900 p-4 text-sm text-zinc-100 ring-1 ring-amber-400/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-amber-200">Gaze debug (dev only)</h2>
        <span className="font-mono text-xs text-zinc-400">
          {tracking.status === "running"
            ? `${tracking.delegate} · ${frame ? `${frame.fps.toFixed(0)} fps · ${frame.inferenceMs.toFixed(1)} ms` : "warming up"}`
            : tracking.status}
        </span>
      </div>

      {!cameraOn && (
        <p className="text-zinc-400">Turn the camera on to start tracking.</p>
      )}
      {tracking.status === "error" && (
        <p className="text-red-400" role="alert">
          {tracking.error}
        </p>
      )}

      {frame && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <span
            className={`rounded-lg px-3 py-1.5 text-base font-semibold ring-1 ${
              live.state ? STATE_STYLES[live.state] : STATE_STYLES.no_face
            }`}
            aria-live="polite"
          >
            {live.state ? STATE_TEXT[live.state] : "…"}
          </span>
          {live.angles && (
            <dl className="flex gap-6 font-mono text-xs">
              <Reading label="Gaze H" value={`${fmt(live.angles.h, 1)}°`} />
              <Reading label="Gaze V" value={`${fmt(live.angles.v, 1)}°`} />
            </dl>
          )}
        </div>
      )}

      {features && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-xs sm:grid-cols-4">
          <Reading label="Head yaw" value={`${fmt(features.head.yaw, 1)}°`} />
          <Reading
            label="Head pitch"
            value={`${fmt(features.head.pitch, 1)}°`}
          />
          <Reading label="Head roll" value={`${fmt(features.head.roll, 1)}°`} />
          <Reading label="Blink" value={features.blink.toFixed(2)} />
          <Reading label="Iris x" value={fmt(features.iris.x, 3)} />
          <Reading label="Iris y" value={fmt(features.iris.y, 3)} />
          <Reading label="Blend x" value={fmt(features.blendshapes.x, 2)} />
          <Reading label="Blend y" value={fmt(features.blendshapes.y, 2)} />
        </dl>
      )}

      <div className="space-y-3 border-t border-white/10 pt-3">
        <p className="text-xs text-zinc-400">
          Click a button, then hold that gaze for about 5 seconds (there&apos;s
          a 1 second lead-in). Each capture gets its own row below showing how
          it was classified. Gaze H is positive toward your left; Gaze V is
          positive downward.
        </p>
        <div className="flex flex-wrap gap-2">
          {CAPTURE_LABELS.map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => startCapture(label)}
              disabled={tracking.status !== "running"}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-40 ${
                capture?.label === label
                  ? "bg-amber-400 text-zinc-900"
                  : "bg-zinc-700 hover:bg-zinc-600"
              }`}
            >
              {LABEL_TEXT[label].button}
            </button>
          ))}
        </div>
        {capture && (
          <p className="text-amber-200" aria-live="polite">
            {capture.phase === "ready" ? "Get ready: " : "Recording: "}
            {LABEL_TEXT[capture.label].prompt}
          </p>
        )}

        {samples.length > 0 && (
          <>
            <RunSummary samples={samples} />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => downloadJson(samples)}
                className="rounded-full bg-zinc-700 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-600"
              >
                Download JSON
              </button>
              <button
                type="button"
                onClick={clearSamples}
                className="rounded-full px-3 py-1.5 text-xs font-semibold text-zinc-400 hover:text-zinc-200"
              >
                Clear
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Reading({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-zinc-500">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

const SUMMARY_STATES = ["camera", "screen", "away"] as const;

function RunSummary({ samples }: { samples: CaptureSample[] }) {
  const runs = new Map<number, CaptureSample[]>();
  for (const sample of samples) {
    runs.set(sample.run, [...(runs.get(sample.run) ?? []), sample]);
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full font-mono text-xs tabular-nums">
        <thead className="text-zinc-500">
          <tr>
            <th className="py-1 pr-3 text-left font-normal">Run</th>
            <th className="py-1 pr-3 text-right font-normal">Gaze H °</th>
            <th className="py-1 pr-3 text-right font-normal">Gaze V °</th>
            {SUMMARY_STATES.map((state) => (
              <th key={state} className="py-1 pr-3 text-right font-normal">
                {STATE_TEXT[state]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...runs].map(([run, runSamples]) => {
            const open = runSamples.filter((s) => s.blink <= BLINK_THRESHOLD);
            const h = open.length ? meanAndSd(open.map((s) => s.h)) : null;
            const v = open.length ? meanAndSd(open.map((s) => s.v)) : null;
            return (
              <tr key={run} className="border-t border-white/5">
                <td className="py-1 pr-3 whitespace-nowrap">
                  #{run} {runSamples[0].label}
                </td>
                <AngleCell stat={h} />
                <AngleCell stat={v} />
                {SUMMARY_STATES.map((state) => {
                  const share =
                    runSamples.filter((s) => s.state === state).length /
                    runSamples.length;
                  return (
                    <td
                      key={state}
                      className={`py-1 pr-3 text-right ${
                        state === runSamples[0].label
                          ? "text-zinc-100"
                          : "text-zinc-500"
                      }`}
                    >
                      {Math.round(share * 100)}%
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-zinc-500">
        Angles are mean ± SD, skipping blinks. The percentages show how each
        run&apos;s frames were classified; the column matching the run&apos;s
        label is highlighted.
      </p>
    </div>
  );
}

function AngleCell({ stat }: { stat: { mean: number; sd: number } | null }) {
  return (
    <td className="py-1 pr-3 text-right whitespace-nowrap">
      {stat ? (
        <>
          {fmt(stat.mean, 1)}
          <span className="text-zinc-500"> ±{stat.sd.toFixed(1)}</span>
        </>
      ) : (
        "–"
      )}
    </td>
  );
}
