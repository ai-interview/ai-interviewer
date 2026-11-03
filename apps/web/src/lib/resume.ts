import type { SupabaseClient } from "@supabase/supabase-js";

import type { ResumeProfile } from "@/lib/api";

export const MAX_RESUME_BYTES = 10 * 1024 * 1024; // matches the bucket's 10 MB limit
const PDF_TYPE = "application/pdf";
const DOCX_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const RESUME_ACCEPT = `.pdf,.docx,${PDF_TYPE},${DOCX_TYPE}`;

export type Resume = {
  filePath: string;
  createdAt: string | null;
};

export function isSupportedResume(file: File) {
  return (
    file.type === PDF_TYPE ||
    file.type === DOCX_TYPE ||
    file.name.toLowerCase().endsWith(".docx")
  );
}

// Every upload adds a row, so the newest one is the user's current resume.
export async function loadResumes(supabase: SupabaseClient): Promise<Resume[]> {
  const { data } = await supabase
    .from("resumes")
    .select("file_path, created_at")
    .order("created_at", { ascending: false });
  return (data ?? []).map((row) => ({
    filePath: row.file_path,
    createdAt: row.created_at ?? null,
  }));
}

// Stores the resume in Storage (under the user's own folder) and the text and profile in the DB.
export async function saveResume(
  supabase: SupabaseClient,
  userId: string,
  file: File,
  text: string,
  profile: ResumeProfile | null,
): Promise<Resume> {
  const extension = file.name.toLowerCase().endsWith(".docx") ? "docx" : "pdf";
  const path = `${userId}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage
    .from("resumes")
    .upload(path, file, {
      contentType: file.type || "application/octet-stream",
    });
  if (uploadError) throw uploadError;

  const { data, error: insertError } = await supabase
    .from("resumes")
    .insert({
      user_id: userId,
      file_path: path,
      resume_text: text,
      profile,
    })
    .select("created_at")
    .single();
  if (insertError) throw insertError;

  return { filePath: path, createdAt: data.created_at };
}

export async function deleteResumes(
  supabase: SupabaseClient,
  filePaths: string[],
) {
  if (filePaths.length === 0) return;
  const { error } = await supabase
    .from("resumes")
    .delete()
    .in("file_path", filePaths);
  if (error) throw error;
  // The rows are what the app reads, so a leftover file is only wasted space.
  await supabase.storage.from("resumes").remove(filePaths);
}

export async function resumeDownloadUrl(
  supabase: SupabaseClient,
  filePath: string,
) {
  const { data, error } = await supabase.storage
    .from("resumes")
    .createSignedUrl(filePath, 60);
  if (error) throw error;
  return data.signedUrl;
}
