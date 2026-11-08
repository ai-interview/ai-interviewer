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

export type StarStatus = "clear" | "partial" | "missing";
export type StarPart = { status: StarStatus; note: string };

// STAR coaching on one answer (see apps/api/app/services/feedback.py).
export type Feedback = {
  star: Record<"situation" | "task" | "action" | "result", StarPart>;
  strengths: string[];
  improvements: string[];
  resume_suggestions: { title: string; organization: string; reason: string }[];
  used_resume: boolean;
};

export async function getFeedback(request: {
  interview_type: string;
  question: string;
  competencies: string[];
  transcript: string;
}): Promise<Feedback> {
  const headers = await getAuthorizationHeaders();

  let response: Response;
  try {
    response = await fetch(`${API_URL}/feedback`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
  } catch {
    throw new Error(
      `Couldn't reach the API at ${API_URL}. Is the backend running (yarn dev:api)?`,
    );
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      typeof body?.detail === "string"
        ? body.detail
        : `Feedback failed (${response.status}).`,
    );
  }

  return response.json();
}

export type FollowupRequest = {
  interview_type: string;
  question: string;
  latest_question: string;
  transcript: string;
  competencies: string[];
  history: { question: string; answer: string }[];
  excluded_questions: string[];
  followup_index: number;
  generate_followup: boolean;
};
export type FollowupResult = {
  star: Record<"situation" | "task" | "action" | "result", StarStatus> | null;
  followup: string | null;
  target: string;
  source: "llm" | "fallback";
  used_resume: boolean;
};
async function postInterview<T>(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const headers = await getAuthorizationHeaders();
  const response = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      typeof result?.detail === "string"
        ? result.detail
        : `Request failed (${response.status}).`,
    );
  return result;
}
export function getFollowUp(
  body: FollowupRequest,
  signal: AbortSignal,
): Promise<FollowupResult> {
  return postInterview(
    "/followup",
    body,
    AbortSignal.any([signal, AbortSignal.timeout(185000)]),
  );
}
export type FeedbackGroup = {
  question_id: string;
  question: string;
  competencies: string[];
  transcript: string;
  followups: { question: string; answer: string }[];
};
export function getInterviewFeedback(
  interview_type: string,
  questions: FeedbackGroup[],
) {
  return postInterview<{
    feedback: Record<string, Feedback>;
    errors: Record<string, string>;
  }>("/feedback", { interview_type, questions });
}
