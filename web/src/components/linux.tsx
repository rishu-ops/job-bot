import type { ReactNode } from "react";

/** Linux theme building blocks: Ubuntu terminal windows. */

/** Terminal window with a Yaru title bar (title centred). */
export function TerminalWindow({ title, className = "", children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <section className={`overflow-hidden rounded-xl border border-white/10 bg-term-bg/95 shadow-2xl shadow-black/70 backdrop-blur ${className}`}>
      <div className="flex h-10 items-center justify-center border-b border-black/60 bg-term-bar px-4">
        <p className="truncate font-ubuntu text-[13px] font-semibold text-white/85">{title}</p>
      </div>
      <div className="font-term text-term-fg">{children}</div>
    </section>
  );
}

export function Cursor() {
  return <span className="ml-1 inline-block h-[1.05em] w-[0.55em] translate-y-[0.18em] bg-term-fg motion-safe:animate-blink" aria-hidden />;
}
