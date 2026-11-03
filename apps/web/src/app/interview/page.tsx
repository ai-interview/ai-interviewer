import type { Metadata } from "next";

import { InterviewRoom } from "@/components/interview/InterviewRoom";
import { isInterviewType } from "@/lib/interviewTypes";
import { loadProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Practice interview · HireVue AI",
};

type InterviewPageProps = {
  searchParams: Promise<{ type?: string }>;
};

export default async function InterviewPage({
  searchParams,
}: InterviewPageProps) {
  const [{ type }, profile] = await Promise.all([
    searchParams,
    createClient().then(loadProfile),
  ]);
  return (
    <InterviewRoom
      interviewType={
        isInterviewType(type)
          ? type
          : (profile.interviewTypes[0] ?? "general")
      }
      cameraOnStart={profile.cameraOnStart}
      showEyeContact={profile.showEyeContact}
      gazeCenter={profile.gazeCalibration?.center}
    />
  );
}
