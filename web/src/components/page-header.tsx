import type { ReactNode } from "react";
import { Tabs, type TabLink } from "./ui";

export type Tab = TabLink;

/** Page title with an optional action on the right and tabs below. */
export function PageHeader({ title, description, action, tabs }: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  tabs?: Tab[];
}) {
  return (
    <div className="mb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">{title}</h1>
          {description && <p className="mt-1.5 text-sm text-muted">{description}</p>}
        </div>
        {action}
      </div>
      {tabs && <div className="mt-6"><Tabs tabs={tabs} /></div>}
    </div>
  );
}
