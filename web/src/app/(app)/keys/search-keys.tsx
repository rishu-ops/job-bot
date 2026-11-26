import { BrandLogo, type LogoName } from "@/components/brand-logos";
import { Icon } from "@/components/icons";
import { deleteKey, moveKey, retryKey, toggleKey } from "./actions";

export type SearchKeyRow = {
  id: number;
  name: string;
  provider: string;
  providerName: string;
  logo?: LogoName;
  last4: string;
  label: string;
  enabled: boolean;
  /** set aside by the bot until then: used up, or rejected */
  exhaustedUntil: Date | null;
  lastError: string | null;
  usedThisMonth: number;
  monthlyFree: number;
  added: string;
  lastUsed: string | null;
};

const when = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** The user's search keys in the order the bot uses them, each with its state and this month's searches. */
export function SearchKeyList({ keys, now = new Date() }: { keys: SearchKeyRow[]; now?: Date }) {
  const iconBtn = "flex h-8 w-8 items-center justify-center rounded-md text-muted transition hover:bg-surface-2 hover:text-text disabled:pointer-events-none disabled:opacity-30";
  return (
    <ol className="divide-y divide-border rounded-lg border border-border bg-bg">
      {keys.map((k, i) => {
        const aside = !!k.exhaustedUntil && k.exhaustedUntil > now;
        const rejected = aside && k.lastError === "rejected";
        const status = !k.enabled
          ? { text: "Off", cls: "text-muted", dot: "bg-border-strong" }
          : rejected
            ? { text: "Rejected by the provider", cls: "text-bad", dot: "bg-bad" }
            : aside
              ? { text: `Used up · tries again ${when(k.exhaustedUntil!)}`, cls: "text-warn", dot: "bg-warn" }
              : { text: "Working", cls: "text-good", dot: "bg-good" };
        const pct = Math.min(100, (k.usedThisMonth / k.monthlyFree) * 100);
        return (
          <li key={k.id} className={`flex flex-wrap items-center gap-x-4 gap-y-3 p-4 ${k.enabled ? "" : "opacity-60"}`}>
            <span className="w-5 shrink-0 text-center text-sm tabular-nums text-subtle" title="Used in this order">{i + 1}</span>
            {k.logo ? <BrandLogo name={k.logo} className="h-5 w-5 shrink-0" /> : <Icon name="key" className="h-5 w-5 shrink-0 text-muted" />}
            <div className="min-w-0 flex-1 basis-56">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                {k.label || k.providerName}
                {k.label && <span className="font-normal text-muted">{k.providerName}</span>}
                <span className="font-mono font-normal text-muted">••••{k.last4}</span>
                <span className={`inline-flex items-center gap-1.5 text-xs font-normal ${status.cls}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />{status.text}
                </span>
              </p>
              <div className="mt-2 flex items-center gap-3">
                <div className="h-1 w-32 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                  <div className={`h-full rounded-full ${pct >= 90 ? "bg-warn" : "bg-text"}`} style={{ width: `${pct}%` }} />
                </div>
                <span className="text-xs tabular-nums text-muted">
                  {k.usedThisMonth.toLocaleString()} of {k.monthlyFree.toLocaleString()} this month · added {k.added}
                  {k.lastUsed ? ` · last used ${k.lastUsed}` : ""}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {aside && (
                <form action={retryKey}>
                  <input type="hidden" name="id" value={k.id} />
                  <button className="btn-ghost h-8 px-3 text-xs" title="Use it again on the next run">Try again</button>
                </form>
              )}
              <form action={moveKey}>
                <input type="hidden" name="id" value={k.id} /><input type="hidden" name="dir" value="up" />
                <button className={iconBtn} disabled={i === 0} aria-label={`Move ${k.name} up`} title="Use earlier">
                  <Icon name="arrowUp" className="h-4 w-4" />
                </button>
              </form>
              <form action={moveKey}>
                <input type="hidden" name="id" value={k.id} /><input type="hidden" name="dir" value="down" />
                <button className={iconBtn} disabled={i === keys.length - 1} aria-label={`Move ${k.name} down`} title="Use later">
                  <Icon name="arrowDown" className="h-4 w-4" />
                </button>
              </form>
              <form action={toggleKey}>
                <input type="hidden" name="id" value={k.id} />
                <button className="btn-ghost h-8 w-16 px-0 text-xs" aria-label={`${k.enabled ? "Turn off" : "Turn on"} ${k.name}`}>
                  {k.enabled ? "Turn off" : "Turn on"}
                </button>
              </form>
              <form action={deleteKey}>
                <input type="hidden" name="id" value={k.id} />
                <button className={`${iconBtn} hover:bg-bad-soft hover:text-bad`} aria-label={`Remove ${k.name}`} title="Remove">
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </form>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
