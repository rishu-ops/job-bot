import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";
import { InfoTip } from "./info-tip";

/** A card with its title inside, Neon style: title row, body and an optional footer link. `flush` drops the body
 *  padding (for tables), so their rows run to the card's edges under the title row. */
export function Panel({ title, info, action, footer, children, className = "", flush = false }: {
  title: ReactNode;
  /** explanation behind an ⓘ next to the title */
  info?: ReactNode;
  action?: ReactNode;
  footer?: { href: string; label: string };
  children: ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return (
    <section className={`card flex flex-col overflow-hidden ${className}`}>
      <div className={`flex min-h-6 flex-wrap items-center justify-between gap-2 px-5 pt-4 ${flush ? "border-b border-border pb-3" : ""}`}>
        <h2 className="flex items-center text-[15px] font-semibold">{title}{info && <InfoTip side="left">{info}</InfoTip>}</h2>
        {action}
      </div>
      <div className={`flex-1 ${flush ? "" : "px-5 pb-5 pt-4"}`}>{children}</div>
      {footer && (
        <div className="flex justify-end border-t border-border px-5 py-2.5">
          <Link href={footer.href} className="inline-flex items-center gap-1 text-sm font-medium text-muted transition hover:text-text">
            {footer.label}
            <Icon name="arrowRight" className="h-3.5 w-3.5" />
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
    pct >= 90 ? ["bg-bad", "bg-bad-soft", "text-bad"] : pct >= 75 ? ["bg-warn", "bg-warn-soft", "text-warn"] : ["bg-accent", "bg-surface-2", "text-muted"];
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-sm">
        <span>{label}</span>
        <span className={`tabular-nums ${text}`}>
          <b className="text-text">{used.toLocaleString()}</b> / {limit.toLocaleString()} ({Math.round(pct)}%)
          {pct >= 90 && " — almost used up"}
        </span>
      </div>
      <div
        className={`h-1.5 overflow-hidden rounded-full ${track}`}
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

/** One bar per day, the busiest day labelled, hover values and a screen-reader table. */
export function DailyBars({ title, data }: { title: string; data: { day: string; value: number }[] }) {
  const top = niceMax(Math.max(...data.map((d) => d.value)));
  const ticks = [top, top / 2, 0];
  const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);
  const pct = (v: number) => `${(v / top) * 100}%`;
  return (
    <figure>
      <figcaption className="sr-only">{title}</figcaption>
      <div className="flex gap-3 text-xs tabular-nums text-subtle" aria-hidden>
        <div className="flex h-44 flex-col justify-between text-right tabular-nums">
          {ticks.map((t, i) => (
            <span key={t} className={`leading-none ${["-translate-y-1/2", "", "translate-y-1/2"][i]}`}>{t}</span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-44">
            <div className="absolute inset-0 flex flex-col justify-between">
              {ticks.map((t) => <div key={t} className="border-t border-border" />)}
            </div>
            <div className="absolute inset-0 flex items-end gap-1 sm:gap-1.5">
              {data.map((d, i) => {
                const isPeak = i === peak && d.value > 0;
                // keep the hover label inside the chart at both ends
                const tip = i < 2 ? "left-0" : i > data.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
                return (
                  <div key={d.day} className="group relative flex h-full flex-1 items-end">
                    <div className={`w-full ${isPeak ? "bg-accent" : "bg-[#2e5c4b] group-hover:bg-[#3f7d66]"}`} style={{ height: pct(d.value) }} />
                    {isPeak && (
                      <span className="absolute inset-x-0 text-center text-text" style={{ bottom: `calc(${pct(d.value)} + 4px)` }}>{d.value}</span>
                    )}
                    <span className={`pointer-events-none absolute top-0 z-10 hidden whitespace-nowrap rounded-md border border-border-strong bg-surface-2 px-2 py-1 text-text shadow-lg shadow-black group-hover:block ${tip}`}>
                      {d.value} · {fmtDay(d.day)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="mt-2 flex gap-1 tabular-nums sm:gap-1.5">
            {data.map((d, i) => (
              <span key={d.day} className={`flex-1 text-center ${i === peak ? "text-text" : ""}`}>
                {i % 2 === 0 || i === data.length - 1 ? new Date(`${d.day}T00:00:00`).getDate() : ""}
              </span>
            ))}
          </div>
        </div>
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

/** Funnel: each stage with a thin bar at its share of the first stage. */
export function Pipeline({ stages }: { stages: { label: string; value: number; href: string }[] }) {
  const first = Math.max(1, stages[0]?.value ?? 0);
  return (
    <ol className="space-y-4">
      {stages.map((s, i) => {
        const lit = s.value > 0;
        return (
          <li key={s.label}>
            <Link href={s.href} className="group block">
              <div className="mb-2 flex items-baseline justify-between text-sm">
                <span className="font-medium text-muted transition group-hover:text-text">{s.label}</span>
                <span>
                  <b className="text-lg font-semibold tabular-nums">{s.value.toLocaleString()}</b>
                  {i > 0 && <span className="ml-1.5 text-xs text-muted">{Math.round((s.value / first) * 100)}%</span>}
                </span>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <div className={`h-full rounded-full ${i === 0 ? "bg-[#555]" : "bg-text"}`} style={{ width: `${Math.max(lit ? 2 : 0, (s.value / first) * 100)}%` }} />
              </div>
            </Link>
          </li>
        );
      })}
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
