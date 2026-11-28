import type { Metadata } from "next";
import Link from "next/link";

import { AppHeader } from "@/components/AppHeader";
import { InterviewPicker } from "@/components/start/InterviewPicker";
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
  const setup = [
    {
      label: "Resume",
      done: resumes.length > 0,
      detail: "Feedback points to your own experiences.",
    },
    {
      label: "Interview types",
      done: profile.interviewTypes.length > 0,
      detail: "Only the interviews you care about show below.",
    },
  ];

  return (
    <div className="app-backdrop flex min-h-full flex-1 flex-col">
      <AppHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-12 pb-20 sm:px-6 sm:pt-16">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-end">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-sand uppercase">
              Interview practice
            </p>
            <h1 className="mt-3 text-4xl leading-[1.08] font-semibold tracking-[-0.035em] text-balance sm:text-5xl">
              {name ? `Hi, ${name}.` : "Welcome."}{" "}
              <span className="text-muted">
                Let&apos;s practice an interview.
              </span>
            </h1>
          </div>
          <SetupCard items={setup} />
        </div>

        <div className="mt-14">
          <InterviewPicker choices={choices} />
        </div>
      </main>
    </div>
  );
}

/** How far the user is through setup, as a bar and a row per item. */
function SetupCard({
  items,
}: {
  items: { label: string; done: boolean; detail: string }[];
}) {
  const done = items.filter((item) => item.done).length;
  return (
    <section
      aria-labelledby="setup-heading"
      className="rounded-2xl border border-edge bg-panel p-5"
    >
      <h2
        id="setup-heading"
        className="flex items-baseline justify-between text-sm font-semibold"
      >
        Your setup
        <span className="font-normal text-muted tabular-nums">
          {done === items.length ? "All set" : `${done} of ${items.length}`}
        </span>
      </h2>
      <div
        aria-hidden="true"
        className="mt-3 h-1 overflow-hidden rounded-full bg-panel-raised"
      >
        <div
          className="h-full rounded-full bg-accent motion-safe:transition-[width] motion-safe:duration-500"
          style={{ width: `${(done / items.length) * 100}%` }}
        />
      </div>
      <ul className="mt-4 divide-y divide-edge text-sm">
        {items.map((item) => (
          <li key={item.label} className="py-2.5 first:pt-0 last:pb-0">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">{item.label}</span>
              {item.done ? (
                <span className="text-emerald-700">Done</span>
              ) : (
                <Link href="/settings" className="link">
                  Set up ›
                </Link>
              )}
            </div>
            {!item.done && (
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                {item.detail}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
