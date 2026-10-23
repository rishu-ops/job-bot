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
      <p className="flex items-start gap-2 font-mono text-sm leading-tight text-muted">
        <Icon name={icon} className="mt-px h-4 w-4 shrink-0" />
        {label}
        {href && <Icon name="arrowUpRight" className="ml-auto h-4 w-4 shrink-0 opacity-0 transition group-hover:opacity-100" />}
      </p>
      <p className="mt-auto pt-4 font-mono text-3xl font-bold tabular-nums sm:text-4xl">
        {typeof value === "number" ? value.toLocaleString() : value}
      </p>
      {(change !== undefined || hint) && (
        <p className="mt-1 font-mono text-xs text-muted">
          {change !== undefined && <Delta change={change} />} {hint}
        </p>
      )}
    </>
  );
  const cls = "card flex flex-col p-4";
  return href ? (
    <Link href={href} className={`${cls} group transition hover:border-white/25`}>{body}</Link>
  ) : (
    <section className={cls}>{body}</section>
  );
}

export type TabLink = { href: string; label: string; count?: number; active: boolean };

/** Tabs along a bottom border; the active one is green and underlined. */
export function Tabs({ tabs }: { tabs: TabLink[] }) {
  return (
    <nav className="flex max-w-full overflow-x-auto border-b border-border font-mono text-sm">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.active ? "page" : undefined}
          className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2 transition ${
            t.active ? "border-accent text-accent" : "border-transparent text-muted hover:text-text"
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
      <p className="font-mono text-sm text-muted"># {label.toLowerCase()}</p>
      <div className="mt-3 flex-1 text-lg leading-snug">{children}</div>
      {progress !== undefined && (
        <div className="mt-4 flex gap-0.5" aria-hidden>
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} className={`h-2 flex-1 ${i < filled ? "bg-accent" : "bg-white/[0.08]"}`} />
          ))}
        </div>
      )}
    </>
  );
  const cls = "card flex h-full flex-col p-4";
  return href ? <Link href={href} className={`${cls} transition hover:border-white/25`}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** Inline notice, e.g. "notifications are off". */
export function Notice({ tone = "accent", children, href }: { tone?: "accent" | "warn"; children: ReactNode; href?: string }) {
  const cls = `mb-5 flex items-center gap-3 rounded-md border px-4 py-2.5 text-sm ${
    tone === "warn" ? "border-warn/30 bg-warn-soft text-warn" : "border-accent/30 bg-accent-soft text-accent"
  }`;
  const inner = <>{children}{href && <Icon name="arrowRight" className="ml-auto h-4 w-4 shrink-0" />}</>;
  return href ? <Link href={href} className={`${cls} hover:brightness-110`}>{inner}</Link> : <div className={cls}>{inner}</div>;
}
