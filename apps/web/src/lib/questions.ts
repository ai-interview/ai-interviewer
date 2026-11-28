import type { InterviewTypeId } from "@/lib/interviewTypes";

// Matches COMPETENCIES in apps/api/app/services/resume.py, so feedback can line
// a question up with the resume experiences tagged with the same themes.
export type Competency =
  | "leadership"
  | "teamwork"
  | "conflict-resolution"
  | "problem-solving"
  | "ownership"
  | "communication"
  | "adaptability"
  | "learning-from-failure"
  | "customer-focus";

/** "conflict-resolution" → "Conflict resolution". */
export function competencyLabel(competency: Competency) {
  const words = competency.replaceAll("-", " ");
  return words[0].toUpperCase() + words.slice(1);
}

export type Question = {
  id: string;
  text: string;
  competencies: Competency[];
  /** Interview types that ask it; omitted means every type does. */
  types?: InterviewTypeId[];
};

// Most behavioral questions work for any role, so the shared ones (no `types`)
// show up under every interview type after that type's own questions.
export const QUESTIONS: Question[] = [
  // Shared
  {
    id: "conflict-teammate",
    text: "Tell me about a time you disagreed with a teammate. How did you handle it?",
    competencies: ["conflict-resolution", "teamwork", "communication"],
  },
  {
    id: "failure",
    text: "Tell me about a time you failed. What did you learn from it?",
    competencies: ["learning-from-failure", "ownership"],
  },
  {
    id: "led-without-authority",
    text: "Describe a time you took the lead on something without being asked.",
    competencies: ["leadership", "ownership"],
  },
  {
    id: "tight-deadline",
    text: "Tell me about a time you had to deliver under a tight deadline.",
    competencies: ["problem-solving", "adaptability"],
  },
  {
    id: "changing-priorities",
    text: "Describe a time the plan changed suddenly. How did you adapt?",
    competencies: ["adaptability"],
  },
  {
    id: "difficult-feedback",
    text: "Tell me about a time you received difficult feedback. What did you do with it?",
    competencies: ["learning-from-failure", "communication"],
  },
  {
    id: "proudest-project",
    text: "Walk me through the project you're most proud of and your role in it.",
    competencies: ["ownership", "problem-solving"],
  },
  {
    id: "explain-complex",
    text: "Tell me about a time you had to explain something complex to someone without your background.",
    competencies: ["communication"],
  },

  // Software engineering
  {
    id: "swe-hard-bug",
    text: "Tell me about the hardest bug you've tracked down. How did you find and fix it?",
    competencies: ["problem-solving", "ownership"],
    types: ["software-engineering"],
  },
  {
    id: "swe-technical-tradeoff",
    text: "Describe a technical decision where you had to weigh trade-offs. What did you choose and why?",
    competencies: ["problem-solving", "communication"],
    types: ["software-engineering", "data-science"],
  },
  {
    id: "swe-code-review",
    text: "Tell me about a time you pushed back on a design or code review. What happened?",
    competencies: ["conflict-resolution", "communication"],
    types: ["software-engineering"],
  },
  {
    id: "swe-learn-fast",
    text: "Describe a time you had to learn a new technology quickly to get something done.",
    competencies: ["adaptability", "learning-from-failure"],
    types: ["software-engineering", "data-science"],
  },

  // Data science
  {
    id: "ds-messy-data",
    text: "Tell me about a time the data you needed was messy or incomplete. How did you handle it?",
    competencies: ["problem-solving", "adaptability"],
    types: ["data-science"],
  },
  {
    id: "ds-insight-to-action",
    text: "Describe an analysis you did that changed a decision. How did you convince people?",
    competencies: ["communication", "customer-focus"],
    types: ["data-science", "product-management"],
  },
  {
    id: "ds-wrong-result",
    text: "Tell me about a time your model or analysis turned out to be wrong.",
    competencies: ["learning-from-failure", "ownership"],
    types: ["data-science"],
  },

  // Product management
  {
    id: "pm-prioritize",
    text: "Tell me about a time you had to say no to a feature request. How did you decide?",
    competencies: ["customer-focus", "communication"],
    types: ["product-management"],
  },
  {
    id: "pm-align-stakeholders",
    text: "Describe a time you had to align stakeholders who wanted different things.",
    competencies: ["conflict-resolution", "leadership"],
    types: ["product-management", "design"],
  },
  {
    id: "pm-launch-missed",
    text: "Tell me about a launch that didn't go as planned. What did you do?",
    competencies: ["learning-from-failure", "ownership"],
    types: ["product-management", "marketing"],
  },

  // Design
  {
    id: "design-user-research",
    text: "Tell me about a time user research changed your design direction.",
    competencies: ["customer-focus", "adaptability"],
    types: ["design", "product-management"],
  },
  {
    id: "design-defend",
    text: "Describe a time you had to defend a design decision to someone who disagreed.",
    competencies: ["communication", "conflict-resolution"],
    types: ["design"],
  },

  // Marketing
  {
    id: "mkt-campaign",
    text: "Walk me through a campaign you ran. How did you measure whether it worked?",
    competencies: ["ownership", "customer-focus"],
    types: ["marketing"],
  },
  {
    id: "mkt-limited-budget",
    text: "Tell me about a time you had to get results with a limited budget or resources.",
    competencies: ["problem-solving", "adaptability"],
    types: ["marketing", "sales"],
  },

  // Sales
  {
    id: "sales-lost-deal",
    text: "Tell me about a deal you lost. What would you do differently?",
    competencies: ["learning-from-failure", "customer-focus"],
    types: ["sales"],
  },
  {
    id: "sales-objection",
    text: "Describe a time you turned around a customer who was ready to say no.",
    competencies: ["customer-focus", "communication"],
    types: ["sales"],
  },
  {
    id: "sales-difficult-customer",
    text: "Tell me about your most difficult customer and how you handled them.",
    competencies: ["customer-focus", "conflict-resolution"],
    types: ["sales", "marketing"],
  },

  // Finance
  {
    id: "fin-found-error",
    text: "Tell me about a time you found an error in numbers others had already approved.",
    competencies: ["ownership", "communication"],
    types: ["finance", "data-science"],
  },
  {
    id: "fin-recommendation",
    text: "Describe a time your analysis led you to recommend against what leadership wanted.",
    competencies: ["communication", "conflict-resolution"],
    types: ["finance"],
  },
  {
    id: "fin-pressure",
    text: "Tell me about a time you had to deliver an accurate analysis under heavy time pressure.",
    competencies: ["problem-solving", "adaptability"],
    types: ["finance"],
  },
];

/** The type's own questions first, then the ones every type shares. */
export function questionsFor(type: InterviewTypeId): Question[] {
  return [
    ...QUESTIONS.filter((q) => q.types?.includes(type)),
    ...QUESTIONS.filter((q) => !q.types),
  ];
}

export function findQuestion(
  type: InterviewTypeId,
  id: string | null | undefined,
): Question | null {
  return questionsFor(type).find((q) => q.id === id) ?? null;
}

/** Select the next unused bank question without repeating the initial choice. */
export function nextQuestion(
  type: InterviewTypeId,
  askedIds: readonly string[],
) {
  return (
    questionsFor(type).find((question) => !askedIds.includes(question.id)) ??
    null
  );
}
