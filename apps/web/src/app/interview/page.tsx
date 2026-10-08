// import type { Metadata } from "next";

// import { InterviewRoom } from "@/components/interview/InterviewRoom";

// export const metadata: Metadata = {
//   title: "Practice interview · HireVue AI",
// };

// export default function InterviewPage() {
//   return <InterviewRoom />;
// }

import type { Metadata } from "next";

import { InterviewRoom } from "@/components/interview/InterviewRoom";
import { isInterviewType } from "@/lib/interviewTypes";

export const metadata: Metadata = {
  title: "Practice interview · HireVue AI",
};

type InterviewPageProps = {
  searchParams: Promise<{ type?: string }>;
};

export default async function InterviewPage({
  searchParams,
}: InterviewPageProps) {
  const { type } = await searchParams;
  return (
    <InterviewRoom interviewType={isInterviewType(type) ? type : "general"} />
  );
}
