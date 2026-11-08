import Link from "next/link";

const steps = [
  {
    title: "Read the question",
    detail: "Take a moment to think of an example.",
  },
  { title: "Record your answer", detail: "Speak out loud at your own pace." },
  {
    title: "Review your answer",
    detail: "Read your transcript and get feedback.",
  },
];

export default function Home() {
  return (
    <>
      <header className="border-b border-edge">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center px-5 sm:px-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-md text-sm font-semibold tracking-tight"
          >
            <span className="grid size-8 place-items-center rounded-lg bg-indigo-400/15 text-accent">
              <svg
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                className="size-[18px]"
                aria-hidden="true"
              >
                <path d="M4 8v4m4-7v10m4-12v14m4-10v6" />
              </svg>
            </span>
            HireVue AI
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-5 pt-16 pb-16 sm:px-8 sm:pt-24 lg:pt-28">
        <p className="text-xs font-semibold tracking-[0.18em] text-accent uppercase">
          Interview practice
        </p>
        <h1 className="mt-5 max-w-3xl text-4xl leading-[1.05] font-semibold tracking-[-0.045em] text-balance sm:text-6xl lg:text-7xl">
          Practice behavioral interviews out loud.
        </h1>
        <p className="mt-6 max-w-lg text-base leading-relaxed text-muted sm:text-lg">
          Answer a practice question and read back what you said. You can
          practice with just your microphone.
        </p>
        <Link href="/start" className="action action-primary mt-8">
          Start practicing
          <svg
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4"
            aria-hidden="true"
          >
            <path d="M3.5 10h12m-4.5-4.5L15.5 10 11 14.5" />
          </svg>
        </Link>

        <ol className="mt-14 grid max-w-4xl gap-5 border-t border-edge pt-6 sm:mt-20 sm:grid-cols-3 sm:gap-6 sm:pt-8">
          {steps.map((step, index) => (
            <li key={step.title} className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-lg border border-edge bg-panel font-mono text-xs text-accent"
              >
                0{index + 1}
              </span>
              <div>
                <h2 className="text-sm font-semibold">{step.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  {step.detail}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </main>
    </>
  );
}
