import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

/** Shared building blocks: every page composes these instead of hand-rolled boxes. */

export function Card({ className = "", children }: { className?: string; children: ReactNode }) {
  return <section className={`card ${className}`}>{children}</section>;
}

/** Change vs the previous period as plain text: green +n, red −n. */
function Delta({ change }: { change: number }) {
  if (!change) return <span>±0</span>;
  const up = change > 0;
  return <span className={up ? "text-good" : "text-bad"}>{up ? "+" : "−"}{Math.abs(change)}</span>;
}

/** KPI card: icon + label, a big number, an optional change and hint. With `href` the whole card is a link. */
export function StatCard({ icon, label, value, change, hint, href }: {
  icon: IconName;
  label: string;
  value: number | string;
  change?: number;
  hint?: string;
  href?: string;
}) {
  const body = (
    <>
      <p className="flex items-start gap-2 text-sm font-medium leading-tight text-muted">
        <Icon name={icon} className="mt-px h-4 w-4 shrink-0" />
        {label}
        {href && <Icon name="arrowUpRight" className="ml-auto h-4 w-4 shrink-0 opacity-0 transition group-hover:opacity-100" />}
      </p>
      <p className="mt-auto pt-5 text-3xl font-semibold tabular-nums tracking-tight sm:text-[2.5rem] sm:leading-none">
        {typeof value === "number" ? value.toLocaleString() : value}
      </p>
      {(change !== undefined || hint) && (
        <p className="mt-2 text-xs text-muted">
          {change !== undefined && <Delta change={change} />} {hint}
        </p>
      )}
    </>
  );
  const cls = "card flex flex-col p-5";
  return href ? (
    <Link href={href} className={`${cls} group transition hover:border-border-strong hover:bg-[#0f0f0f]`}>{body}</Link>
  ) : (
    <section className={cls}>{body}</section>
  );
}

export type TabLink = { href: string; label: string; count?: number; active: boolean };

/** Tabs along a bottom border; the active one is white and underlined. */
export function Tabs({ tabs }: { tabs: TabLink[] }) {
  return (
    <nav className="flex max-w-full gap-1 overflow-x-auto border-b border-border text-sm">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.active ? "page" : undefined}
          className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-3 pb-3 pt-1 transition ${
            t.active ? "border-text font-medium text-text" : "border-transparent text-muted hover:text-text"
          }`}>
          {t.label}
          {t.count !== undefined && <span className="badge">{t.count.toLocaleString()}</span>}
        </Link>
      ))}
    </nav>
  );
}

/** Highlight card: a label, a sentence and an optional progress row. */
export function InsightCard({ label, children, progress, href }: {
  label: string;
  children: ReactNode;
  /** 0–1, drawn as 12 segments */
  progress?: number;
  href?: string;
}) {
  const filled = Math.round((progress ?? 0) * 12);
  const body = (
    <>
      <p className="text-sm font-medium text-muted">{label}</p>
      <div className="mt-3 flex-1 text-lg leading-snug">{children}</div>
      {progress !== undefined && (
        <div className="mt-4 flex gap-0.5" aria-hidden>
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full ${i < filled ? "bg-accent" : "bg-surface-2"}`} />
          ))}
        </div>
      )}
    </>
  );
  const cls = "card flex h-full flex-col p-5";
  return href ? <Link href={href} className={`${cls} transition hover:border-border-strong hover:bg-[#0f0f0f]`}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** Inline notice, e.g. "notifications are off". */
export function Notice({ tone = "accent", children, href }: { tone?: "accent" | "warn"; children: ReactNode; href?: string }) {
  const cls = `mb-5 flex items-center gap-3 rounded-lg border px-4 py-3 text-sm ${
    tone === "warn" ? "border-warn/25 bg-warn-soft text-warn" : "border-accent/25 bg-accent-soft text-[#7cb8ff]"
  }`;
  const inner = <>{children}{href && <Icon name="arrowRight" className="ml-auto h-4 w-4 shrink-0" />}</>;
  return href ? <Link href={href} className={`${cls} hover:brightness-110`}>{inner}</Link> : <div className={cls}>{inner}</div>;
}
