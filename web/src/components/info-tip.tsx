"use client";

import { useId, useState, type ReactNode } from "react";

/** A small ⓘ next to a setting: hover, focus or tap it to read what the setting means.
 *  It has data-info so forms don't count opening it as an unsaved change. */
export function InfoTip({ children, side = "center" }: { children: ReactNode; side?: "center" | "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const place = side === "left" ? "left-0" : side === "right" ? "right-0" : "left-1/2 -translate-x-1/2";

  return (
    <span className="relative inline-flex align-middle" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        data-info
        aria-label="What does this mean?"
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={(e) => { e.preventDefault(); setOpen((o) => !o); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        className={`ml-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full border text-[10px] font-semibold leading-none transition ${
          open ? "border-text text-text" : "border-subtle text-subtle hover:border-text hover:text-text"
        }`}
      >
        i
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className={`absolute top-full z-40 mt-2 block w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-border-strong bg-surface-2 p-3 text-left text-xs font-normal leading-relaxed text-text shadow-2xl shadow-black ${place}`}
        >
          {children}
        </span>
      )}
    </span>
  );
}
