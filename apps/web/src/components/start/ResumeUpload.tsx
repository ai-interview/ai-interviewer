"use client";

import { useRouter } from "next/navigation";
import { useState, type ChangeEvent } from "react";

import { parseResume } from "@/lib/api";
import {
  INTERVIEW_TYPES,
  interviewTypeLabel,
  isInterviewType,
  type InterviewTypeId,
} from "@/lib/interviewTypes";
import { createClient } from "@/lib/supabase/client";

const MAX_BYTES = 10 * 1024 * 1024; // matches the bucket's 10 MB limit
const PDF_TYPE = "application/pdf";
const DOCX_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

type Status = "idle" | "analyzing" | "saving" | "done";

function isSupportedResume(file: File) {
  return (
    file.type === PDF_TYPE ||
    file.type === DOCX_TYPE ||
    file.name.toLowerCase().endsWith(".docx")
  );
}

// Stores the resume in Storage (under the user's own folder) and the text in the DB.
async function saveResume(file: File, text: string) {
  const supabase = createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) throw new Error("Not signed in.");

  const extension = file.name.toLowerCase().endsWith(".docx") ? "docx" : "pdf";
  const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage
    .from("resumes")
    .upload(path, file, {
      contentType: file.type || "application/octet-stream",
    });
  if (uploadError) throw uploadError;

  const { error: insertError } = await supabase
    .from("resumes")
    .insert({ user_id: user.id, file_path: path, resume_text: text });
  if (insertError) throw insertError;
}

export function ResumeUpload() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("idle");
  const [fileName, setFileName] = useState<string | null>(null);
  const [type, setType] = useState<InterviewTypeId>("general");
  const [detected, setDetected] = useState<InterviewTypeId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setError(null);
    setWarning(null);
    setDetected(null);

    if (!isSupportedResume(file)) {
      setError("Please choose a PDF or DOCX file.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("That file is over 10 MB.");
      return;
    }

    setFileName(file.name);
    setStatus("analyzing");

    let text: string;
    try {
      const result = await parseResume(file);
      text = result.text;
      if (isInterviewType(result.interview_type)) {
        setType(result.interview_type);
        setDetected(result.interview_type);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that resume.");
      setStatus("idle");
      return;
    }

    setStatus("saving");
    try {
      await saveResume(file, text);
    } catch {
      setWarning(
        "We couldn't save your resume, but you can still start practicing.",
      );
    }
    setStatus("done");
  }

  const busy = status === "analyzing" || status === "saving";

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-2xl bg-zinc-900 p-6 ring-1 ring-white/10">
        <h2 className="font-medium">Upload your resume (optional)</h2>
        <p className="mt-1 text-sm text-zinc-400">
          We&apos;ll read it to suggest the best interview type for you. PDF or
          DOCX, up to 10 MB.
        </p>

        <input
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          disabled={busy}
          onChange={handleFileChange}
          className="mt-4 block w-full text-sm text-zinc-300 file:mr-4 file:rounded-full file:border-0 file:bg-indigo-500 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-indigo-400 disabled:opacity-50"
        />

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
          <p className="mt-3 text-sm text-emerald-400">
            Suggested interview type: {interviewTypeLabel(detected)}
          </p>
        )}
        {warning && <p className="mt-3 text-sm text-amber-400">{warning}</p>}
        {error && (
          <p className="mt-3 text-sm text-red-400" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="rounded-2xl bg-zinc-900 p-6 ring-1 ring-white/10">
        <label htmlFor="interview-type" className="font-medium">
          Interview type
        </label>
        <select
          id="interview-type"
          value={type}
          disabled={busy}
          onChange={(e) => {
            if (isInterviewType(e.target.value)) setType(e.target.value);
          }}
          className="mt-3 block w-full rounded-lg bg-zinc-800 px-3 py-2 text-sm ring-1 ring-white/10 outline-none focus:ring-indigo-400 disabled:opacity-50"
        >
          {INTERVIEW_TYPES.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={busy}
          onClick={() => router.push(`/interview?type=${type}`)}
          className="mt-6 w-full rounded-full bg-indigo-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Start interview
        </button>
      </section>
    </div>
  );
}
