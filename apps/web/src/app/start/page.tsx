import type { Metadata } from "next";
import Link from "next/link";

import { AppHeader } from "@/components/AppHeader";
import { INTERVIEW_TYPES } from "@/lib/interviewTypes";
import { loadProfile } from "@/lib/profile";
import { loadResumes } from "@/lib/resume";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Get started · HireVue AI",
};

export default async function StartPage() {
  const supabase = await createClient();
  const [profile, resumes] = await Promise.all([
    loadProfile(supabase),
    loadResumes(supabase),
  ]);
  const name = profile.displayName;
  // Until the user picks interview types in Settings, offer all of them.
  const choices =
    profile.interviewTypes.length > 0
      ? INTERVIEW_TYPES.filter((t) => profile.interviewTypes.includes(t.id))
      : INTERVIEW_TYPES;

  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-950 text-zinc-100">
      <AppHeader />

      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-12">
        <h1 className="text-3xl font-semibold tracking-tight">
          {name ? `Hi, ${name}!` : "Welcome!"}
        </h1>
        <p className="mt-2 mb-8 text-zinc-400">
          Pick an interview to start practicing.
        </p>

        <ul className="grid gap-3 sm:grid-cols-2">
          {choices.map((type) => (
            <li key={type.id}>
              <Link
                href={`/interview?type=${type.id}`}
                className="flex items-center justify-between rounded-2xl bg-zinc-900 px-5 py-4 text-sm font-medium ring-1 ring-white/10 transition hover:bg-zinc-800 hover:ring-indigo-400/60"
              >
                {type.label}
                <span aria-hidden className="text-indigo-300">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>

        {(profile.interviewTypes.length === 0 || resumes.length === 0) && (
          <p className="mt-8 text-sm text-zinc-400">
            {resumes.length === 0
              ? "Upload your resume and choose your interview types in "
              : "Choose the interview types you care about in "}
            <Link
              href="/settings"
              className="font-medium text-indigo-300 hover:underline"
            >
              Settings
            </Link>
            {resumes.length === 0
              ? " and we'll suggest the ones that fit your background."
              : " to shorten this list."}
          </p>
        )}
      </main>
    </div>
  );
}
