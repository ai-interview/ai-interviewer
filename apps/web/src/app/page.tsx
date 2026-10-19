import Link from "next/link";

const features = [
  {
    title: "Practice out loud",
    description:
      "Answer behavioral questions with audio and optional video, just like a real one-way interview.",
  },
  {
    title: "Feedback on substance",
    description:
      "See how well your answer follows STAR, what to expand or cut, and which of your experiences might fit better.",
  },
  {
    title: "Feedback on delivery",
    description:
      "Track filler words, pacing, pauses, and camera eye contact, framed as coaching suggestions rather than scores.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-6 py-24">
      <p className="text-sm font-medium uppercase tracking-widest text-foreground/60">
        HireVue AI
      </p>
      <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
        Practice behavioral interviews with an AI coach.
      </h1>
      <p className="mt-6 max-w-2xl text-lg text-foreground/70">
        Record your answers, then get specific, personalized feedback on what
        you said and how you said it, in a private space built for job seekers,
        not employers.
      </p>

      <div className="mt-10">
        <Link
          // href="/interview"
          href="/start"
          className="inline-block rounded-full bg-foreground px-6 py-3 text-sm font-medium text-background transition hover:opacity-90"
        >
          Start practicing
        </Link>
      </div>

      <ul className="mt-16 grid gap-6 sm:grid-cols-3">
        {features.map((feature) => (
          <li
            key={feature.title}
            className="rounded-2xl border border-foreground/10 p-6"
          >
            <h2 className="font-medium">{feature.title}</h2>
            <p className="mt-2 text-sm text-foreground/70">
              {feature.description}
            </p>
          </li>
        ))}
      </ul>
    </main>
  );
}
