import type { ReactNode } from "react";
import { PillTabs, type PillTab } from "./ui";

export type Tab = PillTab;

/** Page title with an optional action on the right and pill tabs below. */
export function PageHeader({ title, description, action, tabs }: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  tabs?: Tab[];
}) {
  return (
    <div className="mb-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-medium tracking-tight">{title}</h1>
          {description && <p className="mt-1.5 text-sm text-muted">{description}</p>}
        </div>
        {action}
      </div>
      {tabs && <div className="mt-5"><PillTabs tabs={tabs} /></div>}
    </div>
  );
}
