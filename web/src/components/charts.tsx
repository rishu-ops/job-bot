import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";

/** Card with a title row, body and an optional footer link. */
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
        <h2 className="text-lg font-medium tracking-tight">{title}</h2>
        {action}
      </div>
      <div className="flex-1 px-5 pb-5 pt-4">{children}</div>
      {footer && (
        <div className="flex justify-end px-5 pb-4">
          <Link href={footer.href} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm text-accent transition hover:bg-accent-soft">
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

/** Single-series area chart with a glow, the busiest day highlighted, hover values and a screen-reader table. */
export function DailyBars({ title, data }: { title: string; data: { day: string; value: number }[] }) {
  const top = niceMax(Math.max(...data.map((d) => d.value)));
  const ticks = [top, top / 2, 0];
  const W = 600, H = 180;
  const x = (i: number) => (data.length > 1 ? (i / (data.length - 1)) * W : W / 2);
  const y = (v: number) => H - (v / top) * (H - 8) - 4;
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join(" ");
  const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);
  return (
    <figure>
      <figcaption className="sr-only">{title}</figcaption>
      <div className="flex gap-3" aria-hidden>
        <div className="flex h-48 flex-col justify-between text-right text-xs tabular-nums text-muted">
          {ticks.map((t, i) => (
            <span key={t} className={`leading-none ${["-translate-y-1/2", "", "translate-y-1/2"][i]}`}>{t}</span>
          ))}
        </div>
        <div className="relative h-48 flex-1">
          <div className="absolute inset-0 flex flex-col justify-between">
            {ticks.map((t) => <div key={t} className="border-t border-dashed border-white/[0.07]" />)}
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            <defs>
              <linearGradient id="area-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
              <filter id="glow" x="-10%" y="-50%" width="120%" height="200%">
                <feGaussianBlur stdDeviation="4" result="b" />
                <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>
            <path d={`${line} L${W},${H} L0,${H} Z`} fill="url(#area-fill)" />
            <path d={line} fill="none" stroke="#d9ccff" strokeWidth="2.5" vectorEffect="non-scaling-stroke" filter="url(#glow)" strokeLinejoin="round" />
          </svg>
          {/* busiest day: a frosted column with its value */}
          {data[peak]?.value > 0 && (
            <div className="pointer-events-none absolute bottom-0 top-0 w-8 -translate-x-1/2" style={{ left: `${(x(peak) / W) * 100}%` }}>
              <div className="absolute inset-x-0 bottom-0 rounded-full bg-gradient-to-t from-transparent via-white/10 to-white/20" style={{ top: `${(y(data[peak].value) / H) * 100}%` }} />
              <span className="absolute left-1/2 -translate-x-1/2 -translate-y-[130%] rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-black" style={{ top: `${(y(data[peak].value) / H) * 100}%` }}>
                {data[peak].value}
              </span>
            </div>
          )}
          <div className="absolute inset-0 flex">
            {data.map((d) => (
              <div key={d.day} className="group relative flex-1">
                <div className="pointer-events-none absolute left-1/2 top-2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-full border border-border bg-surface-2 px-2.5 py-1 text-xs shadow-lg group-hover:block">
                  <b>{d.value}</b> <span className="text-muted">· {fmtDay(d.day)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="ml-9 mt-3 flex justify-between text-xs text-muted" aria-hidden>
        {data.filter((_, i) => i % 2 === 0 || i === data.length - 1).map((d) => (
          <span key={d.day} className={d.day === data[peak]?.day ? "rounded-full border border-border px-1.5 text-text" : ""}>
            {new Date(`${d.day}T00:00:00`).getDate()}
          </span>
        ))}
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

/** Funnel: each stage as a row of segments, its share of the first stage lit. */
export function Pipeline({ stages }: { stages: { label: string; value: number; href: string }[] }) {
  const first = Math.max(1, stages[0]?.value ?? 0);
  const colors = ["bg-accent", "bg-good", "bg-good", "bg-good"];
  return (
    <ol className="space-y-4">
      {stages.map((s, i) => {
        const lit = Math.max(s.value ? 1 : 0, Math.round((s.value / first) * 16));
        return (
          <li key={s.label}>
            <Link href={s.href} className="group block">
              <div className="mb-2 flex items-baseline justify-between text-sm">
                <span className="text-muted group-hover:text-accent">{s.label}</span>
                <span>
                  <b className="text-lg font-medium tabular-nums">{s.value.toLocaleString()}</b>
                  {i > 0 && <span className="ml-1.5 text-xs text-muted">{Math.round((s.value / first) * 100)}%</span>}
                </span>
              </div>
              <div className="flex gap-1" aria-hidden>
                {Array.from({ length: 16 }, (_, j) => (
                  <span key={j} className={`h-2.5 flex-1 rounded-sm ${j < lit ? colors[i] : "bg-white/[0.06]"}`} />
                ))}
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
