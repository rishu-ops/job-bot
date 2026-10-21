import Link from "next/link";
import type { ReactNode } from "react";

export type Tab = { href: string; label: string; count?: number; active: boolean };

/** Page title with an optional action on the right and underline tabs below. */
export function PageHeader({ title, description, action, tabs }: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  tabs?: Tab[];
}) {
  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {action}
      </div>
      {tabs && (
        <nav className="mt-5 flex gap-5 overflow-x-auto border-b border-border">
          {tabs.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              aria-current={t.active ? "page" : undefined}
              className={`-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 pb-2.5 text-sm ${
                t.active ? "border-accent font-medium text-text" : "border-transparent text-muted hover:text-text"
              }`}
            >
              {t.label}
              {t.count !== undefined && <span className="badge">{t.count.toLocaleString()}</span>}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
