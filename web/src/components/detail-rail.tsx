import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";

/** The right-hand column of key/value groups, like Neon's Branch / Project / Usage panel. Each group folds. */
export function DetailRail({ children }: { children: ReactNode }) {
  return <aside className="divide-y divide-border border-y border-border">{children}</aside>;
}

export type Detail = {
  label: string;
  value: ReactNode;
  /** makes the value an underlined link */
  href?: string;
  /** grey value, e.g. "Off" or "None yet" */
  dim?: boolean;
};

export function DetailGroup({ title, note, rows, open = true }: {
  title: string;
  /** a grey line under the title, e.g. "Since Oct 1" */
  note?: string;
  rows: Detail[];
  open?: boolean;
}) {
  return (
    <details open={open} className="group/d px-1 py-4">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <Icon name="chevronDown" className="h-3.5 w-3.5 text-muted transition group-open/d:rotate-0 -rotate-90" />
      </summary>
      {note && <p className="mt-2 text-[13px] text-muted">{note}</p>}
      <dl className="mt-3 space-y-2.5 text-[13px]">
        {rows.map((r) => (
          <div key={r.label} className="grid grid-cols-[112px_1fr] gap-3">
            <dt className="text-muted">{r.label}</dt>
            <dd className={`min-w-0 break-words ${r.dim ? "text-subtle" : ""}`}>
              {r.href ? (
                <Link href={r.href} className="underline decoration-border-strong underline-offset-[3px] transition hover:decoration-text">{r.value}</Link>
              ) : r.value}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
