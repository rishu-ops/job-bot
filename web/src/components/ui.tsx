import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

/** Shared building blocks: every page composes these instead of hand-rolled boxes. */

export function Card({ className = "", children }: { className?: string; children: ReactNode }) {
  return <section className={`card ${className}`}>{children}</section>;
}

/** Round icon chip, as used on stat cards and list rows. */
export function IconChip({ name, tone = "muted" }: { name: IconName; tone?: "muted" | "accent" }) {
  return (
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
      tone === "accent" ? "bg-accent-soft text-accent" : "bg-white/[0.06] text-muted"
    }`}>
      <Icon name={name} className="h-4 w-4" />
    </span>
  );
}

/** Change pill: lime up, orange-red down. */
export function DeltaPill({ change }: { change: number }) {
  if (!change) return null;
  const up = change > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
      up ? "bg-good text-black" : "bg-bad text-white"
    }`}>
      <Icon name={up ? "arrowUp" : "arrowDown"} className="h-3 w-3" />
      {up ? "+" : "−"}{Math.abs(change)}
    </span>
  );
}

/** KPI card: icon + label, a big number, an optional change pill and a round arrow link. */
export function StatCard({ icon, label, value, change, hint, href }: {
  icon: IconName;
  label: string;
  value: number | string;
  change?: number;
  hint?: string;
  href?: string;
}) {
  return (
    <Card className="flex flex-col p-4 sm:p-5">
      <div className="flex items-center gap-2.5">
        <span className="hidden sm:block"><IconChip name={icon} /></span>
        <p className="text-sm leading-tight text-muted">{label}</p>
        {href && (
          <Link href={href} aria-label={`Open ${label}`}
            className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border text-muted transition hover:border-accent hover:text-accent">
            <Icon name="arrowUpRight" className="h-4 w-4" />
          </Link>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-6 sm:gap-3">
        <span className="text-3xl font-medium sm:text-4xl tabular-nums tracking-tight">
          {typeof value === "number" ? value.toLocaleString() : value}
        </span>
        {change !== undefined && <DeltaPill change={change} />}
      </div>
      {hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
    </Card>
  );
}

export type PillTab = { href: string; label: string; count?: number; active: boolean };

/** Segmented pill tabs: the active tab is a white pill, like a view switcher. */
export function PillTabs({ tabs }: { tabs: PillTab[] }) {
  return (
    <nav className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-border bg-surface p-1">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.active ? "page" : undefined}
          className={`flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm transition ${
            t.active ? "bg-white font-medium text-black" : "text-muted hover:bg-white/[0.06] hover:text-text"
          }`}>
          {t.label}
          {t.count !== undefined && (
            <span className={`rounded-full px-1.5 text-xs tabular-nums ${t.active ? "bg-black/10" : "bg-white/[0.06]"}`}>
              {t.count.toLocaleString()}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}

/** Purple gradient highlight card with a headline and a segmented progress row. */
export function InsightCard({ label, children, progress, href }: {
  label: string;
  children: ReactNode;
  /** 0–1, drawn as 12 segments */
  progress?: number;
  href?: string;
}) {
  const filled = Math.round((progress ?? 0) * 12);
  const body = (
    <div className="relative flex h-full flex-col overflow-hidden rounded-[20px] bg-gradient-to-br from-[#a888ff] via-[#8a62f6] to-[#6a3fe0] p-5 text-white shadow-[0_20px_60px_-20px_rgb(155_123_255/0.6)]">
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/20 blur-3xl" />
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-xs font-medium backdrop-blur">
        <Icon name="sparkle" className="h-3.5 w-3.5" /> {label}
      </span>
      <div className="mt-5 flex-1 text-xl font-medium leading-snug">{children}</div>
      {progress !== undefined && (
        <div className="mt-5 flex gap-1" aria-hidden>
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} className={`h-3 flex-1 rounded ${i < filled ? "bg-white" : "bg-white/25"}`} />
          ))}
        </div>
      )}
    </div>
  );
  return href ? <Link href={href} className="block h-full transition hover:brightness-105">{body}</Link> : body;
}

/** Inline notice, e.g. "notifications are off". */
export function Notice({ tone = "accent", children, href }: { tone?: "accent" | "warn"; children: ReactNode; href?: string }) {
  const cls = `mb-5 flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm ${
    tone === "warn" ? "border-warn/30 bg-warn-soft text-warn" : "border-accent/30 bg-accent-soft text-accent"
  }`;
  const inner = <>{children}{href && <Icon name="arrowRight" className="ml-auto h-4 w-4 shrink-0" />}</>;
  return href ? <Link href={href} className={`${cls} hover:brightness-110`}>{inner}</Link> : <div className={cls}>{inner}</div>;
}
