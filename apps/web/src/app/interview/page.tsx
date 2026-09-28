import type { Metadata } from "next";

import { InterviewRoom } from "@/components/interview/InterviewRoom";

export const metadata: Metadata = {
  title: "Practice interview · HireVue AI",
};

export default function InterviewPage() {
  return <InterviewRoom />;
}
