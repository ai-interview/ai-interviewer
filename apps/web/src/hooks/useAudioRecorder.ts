"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MAX_DURATION_MS = 5 * 60 * 1000;

// Chrome/Firefox record webm/opus; Safari only supports mp4.
const PREFERRED_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/mp4",
];

function pickMimeType() {
  return PREFERRED_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
}

/**
 * Records microphone audio with MediaRecorder. Exposes elapsed time and a live
 * input level (0-1) so the UI can show that recording is actually happening.
 */
export function useAudioRecorder(onRecorded: (audio: Blob) => void) {
  const startingRef = useRef(false);
  const alive = useRef(true);
  const [starting, setStarting] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const frameRef = useRef<number | null>(null);
  const onRecordedRef = useRef(onRecorded);

  useEffect(() => {
    onRecordedRef.current = onRecorded;
  }, [onRecorded]);

  const cleanup = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void audioContextRef.current?.close();
    audioContextRef.current = null;
    setLevel(0);
  }, []);

  const stop = useCallback(() => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }, []);

  const start = useCallback(async () => {
    if (startingRef.current || recorderRef.current?.state === "recording")
      return false;
    startingRef.current = true;
    setStarting(true);
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    } catch (e) {
      setError(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Microphone permission was denied."
          : "Couldn't access the microphone.",
      );
      startingRef.current = false;
      setStarting(false);
      return false;
    }
    if (!alive.current) {
      stream.getTracks().forEach((t) => t.stop());
      return false;
    }
    streamRef.current = stream;

    try {
      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined,
      );
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => {
        setIsRecording(false);
        cleanup();
        onRecordedRef.current(
          new Blob(chunks, { type: recorder.mimeType || "audio/webm" }),
        );
      };
      recorderRef.current = recorder;

      // Input level meter + timer, updated every animation frame.
      const audioContext = new AudioContext();
      audioContextRef.current = audioContext;
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 512;
      audioContext.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const startedAt = performance.now();

      const tick = () => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
        setLevel(Math.min(1, Math.sqrt(sum / samples.length) * 4));

        const elapsed = performance.now() - startedAt;
        setElapsedMs(elapsed);
        if (elapsed >= MAX_DURATION_MS) {
          stop();
          return;
        }
        frameRef.current = requestAnimationFrame(tick);
      };

      recorder.start();
      setElapsedMs(0);
      setIsRecording(true);
      frameRef.current = requestAnimationFrame(tick);
      return true;
    } catch {
      cleanup();
      setError("Could not start recording.");
      return false;
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, [cleanup, stop]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        if (recorder.state === "recording") recorder.stop();
      }
      cleanup();
    };
  }, [cleanup]);

  return { starting, isRecording, elapsedMs, level, error, start, stop };
}
