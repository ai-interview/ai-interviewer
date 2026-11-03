import type { ReactNode } from "react";

export function SettingsCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl bg-zinc-900 p-6 ring-1 ring-white/10">
      <h2 className="font-medium">{title}</h2>
      {description && (
        <p className="mt-1 text-sm text-zinc-400">{description}</p>
      )}
      <div className="mt-4">{children}</div>
    </section>
  );
}
