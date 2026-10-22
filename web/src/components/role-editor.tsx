"use client";

import { useEffect, useState } from "react";
import type { Role } from "@/lib/types";

/** Edit the list of job types. Submits them as JSON in a hidden "roles" input. */
export function RoleEditor({ defaultValue, onChange }: { defaultValue: Role[]; onChange?: (roles: Role[]) => void }) {
  const [roles, setRoles] = useState<Role[]>(defaultValue.length ? defaultValue : [{ search: "", titleWords: [] }]);
  // onChange should be stable (a state setter): it runs whenever the value changes
  useEffect(() => onChange?.(roles), [roles, onChange]);

  const update = (i: number, patch: Partial<Role>) =>
    setRoles((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : patch.main ? { ...r, main: false } : r)));

  return (
    <div className="space-y-3">
      <input type="hidden" name="roles" value={JSON.stringify(roles.filter((r) => r.search.trim()))} />
      {roles.map((role, i) => (
        <div key={i} className="rounded-lg border border-border bg-surface-2 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Search for</label>
              <input
                value={role.search}
                onChange={(e) => update(i, { search: e.target.value })}
                placeholder="e.g. Frontend Developer"
                className="input"
              />
            </div>
            <div>
              <label className="label">Title words</label>
              <input
                value={role.titleWords.join(", ")}
                onChange={(e) =>
                  update(i, { titleWords: e.target.value.split(",").map((w) => w.trim().toLowerCase()) })
                }
                onBlur={() => update(i, { titleWords: role.titleWords.filter(Boolean) })}
                placeholder="frontend, react, ui developer"
                className="input"
              />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" checked={!!role.main} onChange={() => update(i, { main: true })} />
              Main job type
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={!!role.freshersOnly}
                onChange={(e) => update(i, { freshersOnly: e.target.checked })}
              />
              Freshers only (0–1 yrs)
            </label>
            <button
              type="button"
              onClick={() => setRoles((prev) => prev.filter((_, j) => j !== i))}
              className="ml-auto text-xs text-muted hover:text-bad"
            >
              Remove
            </button>
          </div>
        </div>
      ))}
      <button
        type="button"
        onClick={() => setRoles((prev) => [...prev, { search: "", titleWords: [] }])}
        className="btn-ghost"
      >
        + Add job type
      </button>
    </div>
  );
}
