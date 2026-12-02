export const INTERVIEW_TYPES = [
  { id: "software-engineering", label: "Software engineering" },
  { id: "data-science", label: "Data science" },
  { id: "product-management", label: "Product management" },
  { id: "design", label: "Design" },
  { id: "marketing", label: "Marketing" },
  { id: "sales", label: "Sales" },
  { id: "finance", label: "Finance" },
  { id: "general", label: "General behavioral" },
] as const;

export type InterviewTypeId = (typeof INTERVIEW_TYPES)[number]["id"];

export function isInterviewType(
  value: string | null | undefined,
): value is InterviewTypeId {
  return INTERVIEW_TYPES.some((type) => type.id === value);
}

export function interviewTypeLabel(id: InterviewTypeId) {
  return (
    INTERVIEW_TYPES.find((type) => type.id === id)?.label ??
    "General behavioral"
  );
}

export const INTERVIEW_MODES = [
  {
    id: "continuous",
    label: "Continuous",
    description: "Follow-up questions and as many questions as you like.",
  },
  {
    id: "one-off",
    label: "One-off",
    description: "One question, one answer, then your feedback.",
  },
] as const;

export type InterviewMode = (typeof INTERVIEW_MODES)[number]["id"];

export function isInterviewMode(
  value: string | null | undefined,
): value is InterviewMode {
  return INTERVIEW_MODES.some((mode) => mode.id === value);
}
