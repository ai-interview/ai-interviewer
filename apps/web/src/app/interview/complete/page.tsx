import type { Metadata } from "next";

import { AppHeader } from "@/components/AppHeader";
import { InterviewSummary } from "@/components/interview/InterviewSummary";
import { loadProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Interview complete · HireVue AI",
};

export default async function InterviewCompletePage() {
  const profile = await createClient().then(loadProfile);
  return (
    <div className="app-backdrop flex min-h-full flex-1 flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">
        <InterviewSummary calibrated={profile.gazeCalibration !== null} />
      </main>
    </div>
  );
}
