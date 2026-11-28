import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AppHeader } from "@/components/AppHeader";
import { SettingsPanel } from "@/components/settings/SettingsPanel";
import { loadProfile } from "@/lib/profile";
import { loadResumes } from "@/lib/resume";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Settings · HireVue AI",
};

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [profile, resumes] = await Promise.all([
    loadProfile(supabase),
    loadResumes(supabase),
  ]);

  return (
    <div className="app-backdrop flex min-h-full flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-12">
        <h1 className="mb-10 text-3xl leading-tight font-semibold tracking-[-0.03em] text-balance sm:text-4xl">
          Settings.{" "}
          <span className="text-muted">
            Your profile, resume, and practice preferences.
          </span>
        </h1>
        <SettingsPanel
          userId={user.id}
          email={user.email ?? null}
          profile={profile}
          resumes={resumes}
        />
      </main>
    </div>
  );
}
