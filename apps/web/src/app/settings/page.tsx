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
    <div className="flex min-h-full flex-1 flex-col bg-zinc-950 text-zinc-100">
      <AppHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-12">
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-2 mb-8 text-zinc-400">
          Manage your profile, resume, and practice preferences.
        </p>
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
