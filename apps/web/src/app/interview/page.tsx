import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { InterviewRoom } from "@/components/interview/InterviewRoom";
import { isInterviewMode, isInterviewType } from "@/lib/interviewTypes";
import { loadProfile } from "@/lib/profile";
import { findQuestion } from "@/lib/questions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Practice interview · HireVue AI",
};

type InterviewPageProps = {
  searchParams: Promise<{ type?: string; question?: string; mode?: string }>;
};

export default async function InterviewPage({
  searchParams,
}: InterviewPageProps) {
  const [{ type, question: questionId, mode }, profile] = await Promise.all([
    searchParams,
    createClient().then(loadProfile),
  ]);
  // The interview and question are chosen on the start page.
  const question = isInterviewType(type)
    ? findQuestion(type, questionId)
    : null;
  if (!isInterviewType(type) || !question) redirect("/start");

  return (
    <InterviewRoom
      interviewType={type}
      // Links from before modes existed open a continuous interview.
      mode={isInterviewMode(mode) ? mode : "continuous"}
      question={question}
      displayName={profile.displayName}
      cameraOnStart={profile.cameraOnStart}
      showEyeContact={profile.showEyeContact}
      gazeCenter={profile.gazeCalibration?.center}
    />
  );
}
