"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { JOB_TABS } from "@/lib/types";
import { Icon, Logo, type IconName } from "./icons";
import { SignOutButton } from "./sign-out-button";

type NavItem = { href: string; label: string; icon: IconName; section?: string; children?: { key: string; label: string }[] };

const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: "dashboard", section: "Main" },
  { href: "/jobs", label: "Jobs", icon: "briefcase", children: JOB_TABS.map(({ key, label }) => ({ key, label })) },
  { href: "/posts", label: "LinkedIn posts", icon: "megaphone" },
  { href: "/profile", label: "Job profile", icon: "user", section: "Settings" },
  { href: "/notifications", label: "Notifications", icon: "bell" },
  { href: "/email", label: "Email to HR", icon: "mail" },
  { href: "/keys", label: "API keys & usage", icon: "key" },
];

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

/** Sidebar + breadcrumb top bar around every signed-in page. On phones the sidebar is a slide-in drawer. */
export function AppShell({ user, children }: { user: { name: string; email: string }; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <div className="min-h-screen md:flex">
      {open && <div className="fixed inset-0 z-30 bg-black/60 md:hidden" onClick={close} aria-hidden />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-border bg-sidebar transition-transform md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center gap-2.5 px-4 py-4">
          <Logo />
          <div className="min-w-0">
            <p className="font-semibold leading-tight">Job Radar</p>
            <p className="truncate text-xs text-muted">{user.name}</p>
          </div>
          <button onClick={close} className="ml-auto text-muted hover:text-text md:hidden" aria-label="Close menu">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        <Suspense fallback={<div className="flex-1" />}>
          <Nav onNavigate={close} />
        </Suspense>

        <div className="border-t border-border px-4 py-3">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="mb-2 truncate text-xs text-muted">{user.email}</p>
          <SignOutButton />
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex h-12 items-center gap-3 border-b border-border bg-bg/85 px-4 backdrop-blur md:px-8">
          <button onClick={() => setOpen(true)} className="text-muted hover:text-text md:hidden" aria-label="Open menu">
            <Icon name="menu" className="h-5 w-5" />
          </button>
          <Suspense>
            <Breadcrumbs />
          </Suspense>
        </header>
        <main className="px-4 py-6 md:px-8 md:py-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}

function Nav({ onNavigate }: { onNavigate: () => void }) {
  const path = usePathname();
  const tab = useSearchParams().get("tab") ?? JOB_TABS[0].key;
  const [collapsed, setCollapsed] = useState<string[]>([]);

  return (
    <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2 text-sm">
      {NAV.map((item) => {
        const active = isActive(path, item.href);
        const row = `flex items-center gap-2.5 rounded-xl px-3 py-2 transition ${
          active && !item.children
            ? "bg-nav-active font-medium text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.06)] [&>svg]:text-accent"
            : "text-muted hover:bg-white/[0.04] hover:text-text"
        }`;
        const heading = item.section && (
          <p className="px-3 pb-1.5 pt-4 text-[11px] font-medium uppercase tracking-wider text-muted/70 first:pt-1">{item.section}</p>
        );
        if (!item.children) {
          return (
            <div key={item.href}>
              {heading}
              <Link href={item.href} onClick={onNavigate} className={row}>
                <Icon name={item.icon} />
                {item.label}
              </Link>
            </div>
          );
        }
        const isOpen = !collapsed.includes(item.href);
        return (
          <div key={item.href}>
            {heading}
            <button
              type="button"
              onClick={() => setCollapsed((c) => (isOpen ? [...c, item.href] : c.filter((h) => h !== item.href)))}
              aria-expanded={isOpen}
              className={`${row} w-full`}
            >
              <Icon name={item.icon} />
              {item.label}
              <Icon name="chevronDown" className={`ml-auto h-4 w-4 text-muted transition-transform ${isOpen ? "rotate-180" : ""}`} />
            </button>
            {isOpen && (
              <div className="mt-0.5 space-y-0.5">
                {item.children.map((c) => {
                  const on = active && tab === c.key;
                  return (
                    <Link
                      key={c.key}
                      href={`${item.href}?tab=${c.key}`}
                      onClick={onNavigate}
                      aria-current={on ? "page" : undefined}
                      className={`ml-5 block rounded-xl border-l border-border py-1.5 pl-5 pr-3 transition ${
                        on ? "bg-nav-active font-medium text-white" : "text-muted hover:bg-white/[0.04] hover:text-text"
                      }`}
                    >
                      {c.label}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

function Breadcrumbs() {
  const path = usePathname();
  const tab = useSearchParams().get("tab");
  const item = NAV.find((n) => isActive(path, n.href));
  const crumbs = [
    "Job Radar",
    item?.label ?? "",
    item?.children && (item.children.find((c) => c.key === tab) ?? item.children[0]).label,
  ].filter(Boolean);

  return (
    <ol className="flex min-w-0 items-center gap-1.5 text-sm text-muted">
      {crumbs.map((c, i) => (
        <li key={i} className="flex min-w-0 items-center gap-1.5">
          {i > 0 && <Icon name="chevronRight" className="h-3.5 w-3.5 shrink-0" />}
          <span className={`truncate ${i === crumbs.length - 1 ? "text-text" : ""}`}>{c}</span>
        </li>
      ))}
    </ol>
  );
}
