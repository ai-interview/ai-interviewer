import { createClient } from "@/lib/supabase/client";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type TranscriptSegment = {
  start: number;
  end: number;
  text: string;
};

export type Transcription = {
  text: string;
  language: string | null;
  duration: number;
  segments: TranscriptSegment[];
};

function extensionFor(mimeType: string) {
  if (mimeType.includes("mp4")) return "mp4";
  if (mimeType.includes("ogg")) return "ogg";
  return "webm";
}

async function getAuthorizationHeaders(): Promise<Record<string, string>> {
  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error("Your session has expired. Please sign in again.");
  }

  return { Authorization: `Bearer ${session.access_token}` };
}

export async function transcribeAudio(audio: Blob): Promise<Transcription> {
  const form = new FormData();
  form.append("audio", audio, `answer.${extensionFor(audio.type)}`);
  const headers = await getAuthorizationHeaders();

  let response: Response;
  try {
    response = await fetch(`${API_URL}/transcribe`, {
      method: "POST",
      headers,
      body: form,
    });
  } catch {
    throw new Error(
      `Couldn't reach the API at ${API_URL}. Is the backend running (yarn dev:api)?`,
    );
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      body?.detail ?? `Transcription failed (${response.status}).`,
    );
  }

  return response.json();
}

// The resume condensed by the API for interview feedback (see apps/api/app/services/resume.py).
export type ResumeProfile = {
  summary: string;
  skills: string[];
  education: string[];
  experiences: {
    title: string;
    organization: string;
    dates: string;
    highlights: string[];
    competencies: string[];
  }[];
};

export type ResumeParse = {
  text: string;
  interview_type: string;
  profile: ResumeProfile | null;
};

export async function parseResume(file: File): Promise<ResumeParse> {
  const form = new FormData();
  form.append("resume", file);
  const headers = await getAuthorizationHeaders();

  let response: Response;
  try {
    response = await fetch(`${API_URL}/parse-resume`, {
      method: "POST",
      headers,
      body: form,
    });
  } catch {
    throw new Error(
      `Couldn't reach the API at ${API_URL}. Is the backend running (yarn dev:api)?`,
    );
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      body?.detail ?? `Resume parsing failed (${response.status}).`,
    );
  }

  return response.json();
}
