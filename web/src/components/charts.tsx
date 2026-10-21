import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";

/** Card with a title row, body and an optional "View details" footer link. */
export function Panel({ title, action, footer, children, className = "" }: {
  title: ReactNode;
  action?: ReactNode;
  footer?: { href: string; label: string };
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card flex flex-col ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
        <h2 className="font-medium">{title}</h2>
        {action}
      </div>
      <div className="flex-1 px-5 pb-5 pt-4">{children}</div>
      {footer && (
        <div className="flex justify-end border-t border-border px-5 py-3">
          <Link href={footer.href} className="inline-flex items-center gap-1 text-sm text-accent hover:underline">
            {footer.label}
            <Icon name="chevronRight" className="h-4 w-4" />
          </Link>
        </div>
      )}
    </section>
  );
}

/** KPI tile: label, one big value, optional change vs the previous period (up = good). */
export function StatTile({ label, value, note, delta }: {
  label: string;
  value: number;
  note?: string;
  delta?: { change: number; period: string };
}) {
  const up = (delta?.change ?? 0) >= 0;
  return (
    <div className="card p-5">
      <p className="text-sm text-muted">{label}</p>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className="text-3xl font-semibold tabular-nums tracking-tight">{value.toLocaleString()}</span>
        {delta && delta.change !== 0 && (
          <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${up ? "text-good" : "text-bad"}`}>
            <Icon name={up ? "arrowUp" : "arrowDown"} className="h-3 w-3" />
            {Math.abs(delta.change)} <span className="font-normal text-muted">vs {delta.period}</span>
          </span>
        )}
      </div>
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
    </div>
  );
}

/** Usage against a limit. Fill turns warning at 75%, danger at 90%; track is a light step of the same hue. */
export function Meter({ used, limit, label }: { used: number; limit: number; label: string }) {
  const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  const [fill, track, text] =
    pct >= 90 ? ["bg-bad", "bg-bad-soft", "text-bad"] : pct >= 75 ? ["bg-warn", "bg-warn-soft", "text-warn"] : ["bg-accent", "bg-accent-soft", "text-muted"];
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-sm">
        <span>{label}</span>
        <span className={text}>
          <b className="text-text">{used.toLocaleString()}</b> / {limit.toLocaleString()} ({Math.round(pct)}%)
          {pct >= 90 && " — almost used up"}
        </span>
      </div>
      <div
        className={`h-2.5 overflow-hidden rounded-full ${track}`}
        role="meter"
        aria-valuenow={used}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-label={label}
      >
        <div className={`h-full rounded-full ${fill}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Single-series column chart with a light y-axis grid, hover tooltips and a screen-reader table. */
export function DailyBars({ title, data }: { title: string; data: { day: string; value: number }[] }) {
  const top = niceMax(Math.max(...data.map((d) => d.value)));
  const ticks = [top, top / 2, 0];
  return (
    <figure>
      <figcaption className="sr-only">{title}</figcaption>
      <div className="flex gap-2" aria-hidden>
        <div className="flex h-44 flex-col justify-between text-right text-xs tabular-nums text-muted">
          {ticks.map((t, i) => (
            <span key={t} className={`leading-none ${["-translate-y-1/2", "", "translate-y-1/2"][i]}`}>{t}</span>
          ))}
        </div>
        <div className="relative h-44 flex-1">
          <div className="absolute inset-0 flex flex-col justify-between">
            {ticks.map((t) => <div key={t} className="border-t border-border/70" />)}
          </div>
          <div className="relative flex h-full items-end gap-1">
            {data.map((d) => (
              <div key={d.day} className="group relative flex h-full flex-1 items-end">
                <div
                  className="w-full rounded-t-sm bg-accent/85 transition-colors group-hover:bg-accent"
                  style={{ height: `${(d.value / top) * 100}%`, minHeight: d.value ? 2 : 0 }}
                />
                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-surface-2 px-2 py-1 text-xs shadow-lg group-hover:block">
                  <b>{d.value}</b> <span className="text-muted">· {fmtDay(d.day)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="ml-8 mt-2 flex justify-between text-xs text-muted" aria-hidden>
        <span>{fmtDay(data[0]?.day)}</span>
        <span>{fmtDay(data.at(-1)?.day)}</span>
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.day}>
              <th scope="row">{d.day}</th>
              <td>{d.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Funnel as horizontal bars, each with its share of the first stage. */
export function Pipeline({ stages }: { stages: { label: string; value: number; href: string }[] }) {
  const max = Math.max(1, ...stages.map((s) => s.value));
  const first = stages[0]?.value ?? 0;
  return (
    <ol className="space-y-4">
      {stages.map((s, i) => (
        <li key={s.label}>
          <Link href={s.href} className="group block">
            <div className="mb-1.5 flex items-baseline justify-between text-sm">
              <span className="group-hover:text-accent">{s.label}</span>
              <span>
                <b className="tabular-nums">{s.value.toLocaleString()}</b>
                {i > 0 && first > 0 && <span className="ml-1.5 text-xs text-muted">{Math.round((s.value / first) * 100)}%</span>}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-accent" style={{ width: `${(s.value / max) * 100}%`, opacity: 1 - i * 0.18 }} />
            </div>
          </Link>
        </li>
      ))}
    </ol>
  );
}

/** Round an axis maximum up to an even number ≤ 10, else 1/2/5 × 10ⁿ, so the halfway tick is whole. */
function niceMax(n: number) {
  if (n <= 10) return Math.max(2, Math.ceil(n / 2) * 2);
  const pow = 10 ** Math.floor(Math.log10(n));
  const step = [1, 2, 5, 10].find((m) => m * pow >= n)!;
  return step * pow;
}

function fmtDay(day?: string) {
  if (!day) return "";
  return new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
