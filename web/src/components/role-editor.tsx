"use client";

import { useEffect, useState } from "react";
import { ROLE_PRESETS } from "@/lib/skills";
import type { Role } from "@/lib/types";
import { Chips } from "./chips";
import { Icon } from "./icons";

/** Edit the list of job types. Submits them as JSON in a hidden "roles" input. */
export function RoleEditor({ defaultValue, onChange }: { defaultValue: Role[]; onChange?: (roles: Role[]) => void }) {
  const [roles, setRoles] = useState<Role[]>(defaultValue.length ? defaultValue : [{ search: "", titleWords: [] }]);
  const [openWords, setOpenWords] = useState<number | null>(null);
  // onChange should be stable (a state setter): it runs whenever the value changes
  useEffect(() => onChange?.(roles), [roles, onChange]);

  const update = (i: number, patch: Partial<Role>) =>
    setRoles((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : patch.main ? { ...r, main: false } : r)));
  // picking a known job type fills in its usual title words (if none yet)
  const setSearch = (i: number, search: string) => {
    const preset = ROLE_PRESETS.find((p) => p.search.toLowerCase() === search.trim().toLowerCase());
    update(i, preset && !roles[i].titleWords.length ? { search, titleWords: [...preset.titleWords] } : { search });
  };
  const unused = ROLE_PRESETS.filter((p) => !roles.some((r) => r.search.trim().toLowerCase() === p.search.toLowerCase()));

  // one quiet style for every small action in a row
  const act = "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition";

  return (
    <div>
      <input type="hidden" name="roles" value={JSON.stringify(roles.filter((r) => r.search.trim()))} />
      <datalist id="role-presets">
        {ROLE_PRESETS.map((p) => <option key={p.search} value={p.search} />)}
      </datalist>

      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-bg">
        {roles.map((role, i) => (
          <li key={i}>
            <div className="flex items-center gap-1 py-1.5 pl-2 pr-1.5">
              {/* star = main job type */}
              <button type="button" onClick={() => update(i, { main: true })} aria-pressed={!!role.main}
                title={role.main ? "Your main job type: it scores highest" : "Make this your main job type"}
                className={`${act} w-7 justify-center px-0 ${role.main ? "text-warn" : "text-subtle hover:bg-surface-2 hover:text-text"}`}>
                <Icon name="star" className="h-4 w-4" fill={role.main ? "currentColor" : "none"} />
              </button>
              <input
                value={role.search}
                onChange={(e) => setSearch(i, e.target.value)}
                list="role-presets"
                placeholder="e.g. Frontend Developer"
                aria-label={`Job type ${i + 1}`}
                className="h-8 min-w-0 flex-1 rounded-md bg-transparent px-2 text-sm font-medium outline-none transition placeholder:font-normal placeholder:text-subtle hover:bg-surface-2/60 focus:bg-surface-2"
              />
              {/* a tag you can switch on and off */}
              <button type="button" aria-pressed={!!role.freshersOnly} onClick={() => update(i, { freshersOnly: !role.freshersOnly })}
                title={role.freshersOnly ? "Freshers only: click to turn off" : "Only keep jobs for 0–1 years of experience"}
                className={`inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition ${
                  role.freshersOnly ? "border-good/40 bg-good-soft text-good" : "border-dashed border-border-strong text-muted hover:border-muted hover:text-text"
                }`}>
                {role.freshersOnly ? <Icon name="check" className="h-3 w-3" strokeWidth={2.5} /> : <Icon name="plus" className="h-3 w-3" />}Freshers
              </button>
              <button type="button" onClick={() => setOpenWords(openWords === i ? null : i)} aria-expanded={openWords === i}
                title="Words a job title needs to count as this type"
                className={`${act} border ${openWords === i ? "border-text bg-text text-black" : "border-text/80 text-text hover:border-text hover:bg-surface-2"}`}>
                Keywords
                <Icon name="chevronDown" className={`h-3 w-3 transition-transform ${openWords === i ? "rotate-180" : ""}`} />
              </button>
              <button type="button" onClick={() => setRoles((prev) => prev.filter((_, j) => j !== i))}
                aria-label={`Remove job type ${i + 1}`} title="Remove"
                className={`${act} w-7 justify-center px-0 text-subtle hover:bg-bad-soft hover:text-bad`}>
                <Icon name="close" className="h-3.5 w-3.5" />
              </button>
            </div>
            {openWords === i && (
              <div className="border-t border-border bg-surface px-3 py-3">
                <p className="mb-1.5 text-xs text-muted">A job counts as this type when its title has any of these words</p>
                <Chips value={role.titleWords} onChange={(titleWords) => update(i, { titleWords: titleWords.map((w) => w.toLowerCase()) })}
                  placeholder="Add a word and press Enter, e.g. react" />
              </div>
            )}
          </li>
        ))}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => setRoles((prev) => [...prev, { search: "", titleWords: [] }])}
          className="btn-ghost h-8 px-3 text-xs">
          <Icon name="plus" className="h-3.5 w-3.5" />Add job type
        </button>
        {unused.slice(0, 5).map((p) => (
          <button key={p.search} type="button"
            onClick={() => setRoles((prev) => [...prev.filter((r) => r.search.trim()), { search: p.search, titleWords: [...p.titleWords] }])}
            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-muted transition hover:bg-surface-2 hover:text-text">
            <Icon name="plus" className="h-3 w-3" />{p.search}
          </button>
        ))}
      </div>
    </div>
  );
}
