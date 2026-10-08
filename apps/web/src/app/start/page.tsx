import type { Metadata } from "next";
import Link from "next/link";

import { SignOutButton } from "@/components/auth/SignOutButton";
import { ResumeUpload } from "@/components/start/ResumeUpload";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Get started · HireVue AI",
};

export default async function StartPage() {
  const supabase = await createClient();
  // RLS only lets this user see their own profile row, so no filter is needed.
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .maybeSingle();
  const name = profile?.display_name;

  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-950 text-zinc-100">
      <header className="flex items-center justify-between border-b border-white/10 px-4 py-3 sm:px-6">
        <Link href="/" className="text-sm font-semibold tracking-tight">
          HireVue AI
        </Link>
        <SignOutButton />
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-12">
        <h1 className="text-3xl font-semibold tracking-tight">
          {name ? `Hi, ${name}!` : "Welcome!"}
        </h1>
        <p className="mt-2 mb-8 text-zinc-400">
          Let&apos;s set up your practice session.
        </p>
        <ResumeUpload />
      </main>
    </div>
  );
}
