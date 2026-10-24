import Link from "next/link";
import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { InfoTip } from "./info-tip";

/** Shared building blocks: every page composes these instead of hand-rolled boxes. */

export function Card({ className = "", children }: { className?: string; children: ReactNode }) {
  return <section className={`card ${className}`}>{children}</section>;
}

/** Change vs the previous period, in words: green when up, grey when there is none to compare. */
function Delta({ change, period }: { change: number; period: string }) {
  if (!change) return <span className="text-muted">No change {period}</span>;
  const up = change > 0;
  return <span><span className={up ? "text-good" : "text-bad"}>{up ? "+" : "−"}{Math.abs(change)}</span> <span className="text-muted">{period}</span></span>;
}

export type Stat = { label: string; value: number; href?: string; change?: number; period?: string; info?: ReactNode };

/** Headline numbers in one container split by dividers: label above, the number below, an optional change. */
export function StatStrip({ stats }: { stats: Stat[] }) {
  return (
    <section className="card grid grid-cols-2 overflow-hidden lg:grid-cols-4">
      {stats.map((s, i) => {
        const body = (
          <>
            <span className="flex items-center justify-between text-sm text-muted">
              <span className="flex items-center">{s.label}{s.info && <InfoTip side="left">{s.info}</InfoTip>}</span>
              {s.href && <Icon name="arrowUpRight" className="h-3.5 w-3.5 opacity-0 transition group-hover:opacity-100" />}
            </span>
            <span className="mt-3 block text-3xl font-semibold tabular-nums tracking-tight">{s.value.toLocaleString()}</span>
            {s.change !== undefined && <span className="mt-1.5 block text-xs tabular-nums"><Delta change={s.change} period={s.period ?? ""} /></span>}
          </>
        );
        // dividers between cells: right edge except the last in a row, bottom edge on the first row of the 2-up grid
        const edges = `${i % 2 === 0 ? "border-r" : ""} ${i < stats.length - 2 ? "border-b lg:border-b-0" : ""} ${i < stats.length - 1 ? "lg:border-r" : ""} border-border`;
        return s.href ? (
          <Link key={s.label} href={s.href} className={`group block p-5 transition hover:bg-[#0f0f0f] ${edges}`}>{body}</Link>
        ) : (
          <div key={s.label} className={`p-5 ${edges}`}>{body}</div>
        );
      })}
    </section>
  );
}

export type TabLink = { href: string; label: string; icon?: IconName; count?: number; active: boolean };

/** Tabs along a bottom border: icon, label and a count; the active one is blue with a blue underline. */
export function Tabs({ tabs }: { tabs: TabLink[] }) {
  return (
    <nav className="flex max-w-full gap-6 overflow-x-auto border-b border-border text-sm">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} scroll={false} aria-current={t.active ? "page" : undefined}
          className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 pb-3 pt-1 font-medium transition ${
            t.active ? "border-accent text-accent" : "border-transparent text-muted hover:border-border-strong hover:text-text"
          }`}>
          {t.icon && <Icon name={t.icon} className="h-4 w-4" />}
          {t.label}
          {t.count !== undefined && (
            <span className="rounded-md bg-surface-2 px-1.5 py-px text-xs tabular-nums text-muted">
              {t.count.toLocaleString()}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}

/** Inline notice, e.g. "notifications are off": a quiet row with a coloured dot, not a filled banner. */
export function Notice({ tone = "accent", children, href }: { tone?: "accent" | "warn"; children: ReactNode; href?: string }) {
  const cls = "mb-6 flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 text-sm";
  const inner = (
    <>
      <span className={`h-2 w-2 shrink-0 rounded-full ${tone === "warn" ? "bg-warn" : "bg-accent"}`} aria-hidden />
      <span className="flex-1">{children}</span>
      {href && <Icon name="arrowRight" className="h-4 w-4 shrink-0 text-muted" />}
    </>
  );
  return href ? <Link href={href} className={`${cls} transition hover:border-border-strong`}>{inner}</Link> : <div className={cls}>{inner}</div>;
}

/** On/off switch around a real checkbox, so it still submits "on" with the form. */
export function Switch({ label, description, info, ...input }: {
  label: ReactNode;
  info?: ReactNode;
  description?: ReactNode;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  // htmlFor: without it a click on the label goes to its first control, the ⓘ button, not the switch
  const auto = useId();
  const id = input.id ?? auto;
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start justify-between gap-4">
      <span>
        <span className="flex items-center text-sm font-medium">{label}{info && <InfoTip side="left">{info}</InfoTip>}</span>
        {description && <span className="mt-0.5 block text-sm text-muted">{description}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input type="checkbox" role="switch" className="peer sr-only" {...input} id={id} />
        <span className="h-5 w-9 rounded-full bg-border-strong transition peer-checked:bg-good peer-focus-visible:ring-2 peer-focus-visible:ring-accent/50" />
        <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
      </span>
    </label>
  );
}
