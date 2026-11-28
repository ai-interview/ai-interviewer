"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { VideoTile } from "@/components/interview/VideoTile";
import { SettingsCard } from "@/components/settings/SettingsCard";
import { useCamera } from "@/hooks/useCamera";
import { useFaceLandmarks, type FaceFrame } from "@/hooks/useFaceLandmarks";
import { calibrationCenter, type GazeCalibration } from "@/lib/gaze/calibrate";
import type { GazeCenter } from "@/lib/gaze/classify";
import { CALIBRATION_MS } from "@/lib/gaze/config";
import type { GazeFeatures } from "@/lib/gaze/features";

// After pressing Start, give the user a moment to move their eyes to the camera.
const LEAD_IN_MS = 1000;

type Status = "idle" | "calibrating" | "saving";

type GazeCalibrationSettingsProps = {
  initialCalibration: GazeCalibration | null;
  /** Saves (or, with null, clears) the calibration. Throws if the save fails. */
  onSave: (calibration: GazeCalibration | null) => Promise<void>;
};

export function GazeCalibrationSettings({
  initialCalibration,
  onSave,
}: GazeCalibrationSettingsProps) {
  const [calibration, setCalibration] = useState(initialCalibration);
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState<{
    kind: "saved" | "error";
    text: string;
  } | null>(null);

  async function save(next: GazeCalibration | null, savedText: string) {
    setStatus("saving");
    try {
      await onSave(next);
      setCalibration(next);
      setMessage({ kind: "saved", text: savedText });
    } catch (e) {
      setMessage({
        kind: "error",
        text:
          e instanceof Error && e.message
            ? e.message
            : "Couldn't save your calibration.",
      });
    }
    setStatus("idle");
  }

  return (
    <SettingsCard
      title="Eye contact calibration"
      description="Teaches eye contact feedback where your camera is. Worth doing if your camera isn't centered above your screen, or if feedback says you're looking away when you aren't."
    >
      {status === "calibrating" ? (
        <CalibrationSession
          onCaptured={(center) =>
            save(
              { center, calibratedAt: new Date().toISOString() },
              "Calibration saved.",
            )
          }
          onCancel={() => setStatus("idle")}
        />
      ) : (
        <>
          <p className="text-sm text-muted" suppressHydrationWarning>
            {calibration
              ? `Calibrated on ${new Date(calibration.calibratedAt).toLocaleDateString()}.`
              : "Not calibrated. Using the default, which assumes your camera sits centered above your screen."}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setMessage(null);
                setStatus("calibrating");
              }}
              disabled={status === "saving"}
              className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent-hover motion-safe:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {status === "saving"
                ? "Saving..."
                : calibration
                  ? "Recalibrate"
                  : "Calibrate"}
            </button>
            {calibration && (
              <button
                type="button"
                onClick={() => save(null, "Back to the default.")}
                disabled={status === "saving"}
                className="text-sm text-muted transition hover:text-foreground disabled:opacity-50"
              >
                Reset to default
              </button>
            )}
          </div>
        </>
      )}

      {message && (
        <p
          className={`mt-3 text-sm ${message.kind === "saved" ? "text-emerald-700" : "text-red-700"}`}
          role={message.kind === "error" ? "alert" : undefined}
        >
          {message.text}
        </p>
      )}
    </SettingsCard>
  );
}

type Phase = "setup" | "lead-in" | "capturing";

/**
 * Turns the camera on, waits until a face is visible, then records a few
 * seconds of the user looking at their camera. The camera turns off again
 * when this unmounts.
 */
function CalibrationSession({
  onCaptured,
  onCancel,
}: {
  onCaptured: (center: GazeCenter) => void | Promise<void>;
  onCancel: () => void;
}) {
  const camera = useCamera(true);
  const [phase, setPhase] = useState<Phase>("setup");
  const [error, setError] = useState<string | null>(null);
  const framesRef = useRef<(GazeFeatures | null)[] | null>(null);
  const onCapturedRef = useRef(onCaptured);

  useEffect(() => {
    onCapturedRef.current = onCaptured;
  }, [onCaptured]);

  const onFrame = useCallback((frame: FaceFrame) => {
    framesRef.current?.push(frame.features);
  }, []);

  const tracking = useFaceLandmarks(camera.stream, true, onFrame);
  const faceFound =
    tracking.status === "running" && tracking.frame?.features != null;

  useEffect(() => {
    if (phase === "lead-in") {
      const id = window.setTimeout(() => {
        framesRef.current = [];
        setPhase("capturing");
      }, LEAD_IN_MS);
      return () => window.clearTimeout(id);
    }
    if (phase === "capturing") {
      const id = window.setTimeout(() => {
        const center = calibrationCenter(framesRef.current ?? []);
        framesRef.current = null;
        if (center) {
          void onCapturedRef.current(center);
          return;
        }
        setError(
          "We couldn't see your eyes clearly enough. Check your lighting and try again.",
        );
        setPhase("setup");
      }, CALIBRATION_MS);
      return () => {
        window.clearTimeout(id);
        framesRef.current = null;
      };
    }
  }, [phase]);

  const trackingError =
    tracking.status === "error" ? tracking.error : camera.error;

  let hint: string;
  if (camera.starting || !camera.stream) hint = "Starting your camera...";
  else if (tracking.status !== "running") hint = "Loading face tracking...";
  else if (!faceFound) hint = "We can't see your face yet.";
  else hint = "Face found. Ready when you are.";

  const busy = phase !== "setup";

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-foreground/80">
        Sit the way you do for interviews. When you press Start, look straight
        at your camera lens, not the screen, for about{" "}
        {Math.round(CALIBRATION_MS / 1000)} seconds.
      </p>

      <VideoTile
        label="You"
        stream={camera.stream}
        mirrored
        placeholder={
          <span className="text-sm text-white/70">
            {trackingError ?? "Starting your camera..."}
          </span>
        }
        overlay={
          busy && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-ink/90 px-6 text-center text-white">
              <span className="text-lg font-medium">Look at your camera</span>
              <span className="animate-pulse text-sm text-white/70">
                {phase === "lead-in" ? "Get ready..." : "Hold still..."}
              </span>
            </div>
          )
        }
      />

      {!busy && (
        <p
          className={`text-sm ${trackingError ? "text-red-700" : "text-muted"}`}
          role={trackingError ? "alert" : undefined}
        >
          {trackingError ?? hint}
        </p>
      )}
      {error && !busy && (
        <p className="text-sm text-red-700" role="alert">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setError(null);
            setPhase("lead-in");
          }}
          disabled={busy || !faceFound}
          className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent-hover motion-safe:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Start
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-sm text-muted hover:text-foreground"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
