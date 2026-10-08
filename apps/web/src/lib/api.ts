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

export async function transcribeAudio(audio: Blob): Promise<Transcription> {
  const form = new FormData();
  form.append("audio", audio, `answer.${extensionFor(audio.type)}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}/transcribe`, {
      method: "POST",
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

export type ResumeParse = {
  text: string;
  interview_type: string;
  scores: Record<string, number>;
};

export async function parseResume(file: File): Promise<ResumeParse> {
  const form = new FormData();
  form.append("resume", file);

  let response: Response;
  try {
    response = await fetch(`${API_URL}/parse-resume`, {
      method: "POST",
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
