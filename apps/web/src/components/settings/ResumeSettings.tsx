"use client";

import { useRef, useState, type ChangeEvent } from "react";

import { SettingsCard } from "@/components/settings/SettingsCard";
import { parseResume, type ResumeParse } from "@/lib/api";
import {
  interviewTypeLabel,
  isInterviewType,
  type InterviewTypeId,
} from "@/lib/interviewTypes";
import {
  deleteResumes,
  isSupportedResume,
  MAX_RESUME_BYTES,
  RESUME_ACCEPT,
  resumeDownloadUrl,
  saveResume,
  type Resume,
} from "@/lib/resume";
import { createClient } from "@/lib/supabase/client";

type Status = "idle" | "analyzing" | "saving" | "removing";

type ResumeSettingsProps = {
  userId: string;
  initialResumes: Resume[];
  interviewTypes: InterviewTypeId[];
  onAddInterviewType: (type: InterviewTypeId) => Promise<void>;
};

export function ResumeSettings({
  userId,
  initialResumes,
  interviewTypes,
  onAddInterviewType,
}: ResumeSettingsProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [resumes, setResumes] = useState(initialResumes);
  const [status, setStatus] = useState<Status>("idle");
  const [fileName, setFileName] = useState<string | null>(null);
  const [detected, setDetected] = useState<InterviewTypeId | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = resumes[0] ?? null;
  const busy = status !== "idle";

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Clear the input so picking the same file again still fires onChange.
    event.target.value = "";
    if (!file) return;

    setError(null);
    setDetected(null);
    setConfirmingRemove(false);

    if (!isSupportedResume(file)) {
      setError("Please choose a PDF or DOCX file.");
      return;
    }
    if (file.size > MAX_RESUME_BYTES) {
      setError("That file is over 10 MB.");
      return;
    }

    setFileName(file.name);
    setStatus("analyzing");

    let parsed: ResumeParse;
    try {
      parsed = await parseResume(file);
      if (isInterviewType(parsed.interview_type)) {
        setDetected(parsed.interview_type);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that resume.");
      setStatus("idle");
      return;
    }

    setStatus("saving");
    const supabase = createClient();
    try {
      const saved = await saveResume(
        supabase,
        userId,
        file,
        parsed.text,
        parsed.profile,
      );
      // The new resume replaces the old ones; a failed cleanup only leaves extra rows.
      await deleteResumes(
        supabase,
        resumes.map((r) => r.filePath),
      ).catch(() => {});
      setResumes([saved]);
    } catch {
      setError("We couldn't save your resume. Please try again.");
      setDetected(null);
    }
    setStatus("idle");
  }

  async function handleView() {
    if (!current) return;
    setError(null);
    // Open the tab now: browsers block popups opened after an await.
    const tab = window.open("", "_blank");
    try {
      const url = await resumeDownloadUrl(createClient(), current.filePath);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        window.location.href = url;
      }
    } catch {
      tab?.close();
      setError("Couldn't open your resume.");
    }
  }

  async function handleRemove() {
    setError(null);
    setStatus("removing");
    try {
      await deleteResumes(
        createClient(),
        resumes.map((r) => r.filePath),
      );
      setResumes([]);
      setDetected(null);
    } catch {
      setError("Couldn't remove your resume.");
    }
    setConfirmingRemove(false);
    setStatus("idle");
  }

  return (
    <SettingsCard
      title="Resume"
      description="We read it to suggest the interview types that fit your background. PDF or DOCX, up to 10 MB."
    >
      {current ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-zinc-800/60 px-4 py-3 ring-1 ring-white/10">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">
              Your resume
            </p>
            {current.createdAt && (
              <p className="text-xs text-zinc-400" suppressHydrationWarning>
                Uploaded {new Date(current.createdAt).toLocaleDateString()}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleView}
            disabled={busy}
            className="text-sm font-medium text-indigo-300 hover:underline disabled:opacity-50"
          >
            View
          </button>
        </div>
      ) : (
        <p className="text-sm text-zinc-400">No resume uploaded yet.</p>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={RESUME_ACCEPT}
        disabled={busy}
        onChange={handleFileChange}
        className="hidden"
      />

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="rounded-full bg-indigo-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {current ? "Replace resume" : "Upload resume"}
        </button>

        {current &&
          (confirmingRemove ? (
            <>
              <button
                type="button"
                onClick={handleRemove}
                disabled={busy}
                className="rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500 disabled:opacity-50"
              >
                {status === "removing" ? "Removing..." : "Yes, remove it"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingRemove(false)}
                disabled={busy}
                className="text-sm text-zinc-400 hover:text-zinc-100 disabled:opacity-50"
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingRemove(true)}
              disabled={busy}
              className="text-sm text-zinc-400 transition hover:text-red-300 disabled:opacity-50"
            >
              Remove
            </button>
          ))}
      </div>

      {status === "analyzing" && (
        <p className="mt-3 animate-pulse text-sm text-zinc-400">
          Reading {fileName}...
        </p>
      )}
      {status === "saving" && (
        <p className="mt-3 animate-pulse text-sm text-zinc-400">
          Saving your resume...
        </p>
      )}
      {detected && !busy && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-emerald-400">
            Suggested interview type: {interviewTypeLabel(detected)}
          </span>
          {!interviewTypes.includes(detected) && (
            <button
              type="button"
              onClick={() => onAddInterviewType(detected)}
              className="font-medium text-indigo-300 hover:underline"
            >
              Add to my interview types
            </button>
          )}
        </div>
      )}
      {error && (
        <p className="mt-3 text-sm text-red-400" role="alert">
          {error}
        </p>
      )}
    </SettingsCard>
  );
}
