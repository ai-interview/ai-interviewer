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
  const [starting, setStarting] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const pendingRequest = useRef<AbortController | null>(null);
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
    if (pendingRequest.current || recorderRef.current) return false;
    setError(null);

    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError(
        "Recording is unavailable here. Open the practice room in a browser that supports microphone recording.",
      );
      return false;
    }

    const request = new AbortController();
    pendingRequest.current = request;
    setStarting(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (request.signal.aborted) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }
      streamRef.current = stream;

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
        recorderRef.current = null;
        setIsRecording(false);
        cleanup();
        onRecordedRef.current(
          new Blob(chunks, { type: recorder.mimeType || "audio/webm" }),
        );
      };

      // Update the timer and microphone level while recording.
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
      recorderRef.current = recorder;
      setElapsedMs(0);
      setIsRecording(true);
      frameRef.current = requestAnimationFrame(tick);
      return true;
    } catch (e) {
      if (request.signal.aborted) return false;
      cleanup();
      setError(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Microphone access is blocked. Allow it in your browser’s site settings, then try again."
          : "Couldn’t start recording. Check that a microphone is connected, then try again.",
      );
      return false;
    } finally {
      if (!request.signal.aborted) {
        pendingRequest.current = null;
        setStarting(false);
      }
    }
  }, [cleanup, stop]);

  useEffect(
    () => () => {
      pendingRequest.current?.abort();
      pendingRequest.current = null;
      const recorder = recorderRef.current;
      if (recorder) {
        recorderRef.current = null;
        recorder.onstop = null;
        if (recorder.state === "recording") recorder.stop();
      }
      cleanup();
    },
    [cleanup],
  );

  return { starting, isRecording, elapsedMs, level, error, start, stop };
}
