import Link from "next/link";
import type { ReactNode } from "react";

import { BrandMark } from "@/components/BrandMark";
import { SignOutButton } from "@/components/auth/SignOutButton";

/** Top bar for signed-in pages. `children` renders just left of the settings link. */
export function AppHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="sticky top-[env(safe-area-inset-top,0px)] z-30 border-b border-edge/70 bg-background/75 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-12 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/start" className="rounded-md">
          <BrandMark />
        </Link>
        <nav className="flex items-center gap-5 text-sm">
          {children}
          <Link
            href="/settings"
            className="rounded-sm text-muted transition hover:text-foreground"
          >
            Settings
          </Link>
          <SignOutButton />
        </nav>
      </div>
    </header>
  );
}
