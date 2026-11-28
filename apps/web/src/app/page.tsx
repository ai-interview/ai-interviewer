import Link from "next/link";

import { BrandMark } from "@/components/BrandMark";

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
    <div className="app-backdrop flex min-h-full flex-1 flex-col">
      <header className="border-b border-edge/70">
        <div className="mx-auto flex h-12 w-full max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link href="/" className="rounded-md">
            <BrandMark />
          </Link>
          <Link
            href="/login"
            className="rounded-sm text-sm text-muted transition hover:text-foreground"
          >
            Log in
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-5 pt-16 pb-20 sm:px-8 sm:pt-24 lg:pt-28">
        <p className="text-xs font-semibold tracking-[0.18em] text-sand uppercase">
          Interview practice
        </p>
        <h1 className="mt-5 max-w-4xl text-4xl leading-[1.05] font-semibold tracking-[-0.045em] text-balance sm:text-6xl lg:text-7xl">
          Practice behavioral interviews.{" "}
          <span className="text-muted">Out loud, at your own pace.</span>
        </h1>
        <p className="mt-6 max-w-lg text-base leading-relaxed text-muted sm:text-lg">
          Answer a practice question and read back what you said. You can
          practice with just your microphone.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Link href="/start" className="action action-primary px-6">
            Start practicing
          </Link>
          <a href="#how-it-works" className="link text-sm">
            How it works ›
          </a>
        </div>

        <ol
          id="how-it-works"
          className="mt-16 grid max-w-5xl scroll-mt-8 gap-4 sm:mt-24 sm:grid-cols-3"
        >
          {steps.map((step, index) => (
            <li
              key={step.title}
              className="rounded-2xl border border-edge bg-panel p-6"
            >
              <span
                aria-hidden="true"
                className="block font-mono text-3xl font-medium tracking-tight text-sand tabular-nums"
              >
                0{index + 1}
              </span>
              <h2 className="mt-6 font-semibold">{step.title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                {step.detail}
              </p>
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
