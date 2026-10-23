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
// "Rishu.Dev+jobs@gmail.com" -> "rishu.dev", shown like a Linux user name
const unixName = (email: string) => email.split("@")[0].toLowerCase().replace(/[^a-z0-9._-]/g, "") || "user";

/** Sidebar + a top bar showing the page as a shell prompt (user@job-radar:~/jobs$). On phones the sidebar is a slide-in drawer. */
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
        <div className="flex h-12 items-center gap-2.5 border-b border-border px-4">
          <Logo size="h-7 w-7" />
          <p className="font-mono font-bold">job-radar</p>
          <button onClick={close} className="ml-auto text-muted hover:text-text md:hidden" aria-label="Close menu">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        <Suspense fallback={<div className="flex-1" />}>
          <Nav onNavigate={close} />
        </Suspense>

        <div className="border-t border-border px-4 py-3">
          <p className="truncate font-mono text-sm"><span className="text-accent">{unixName(user.email)}</span>@job-radar</p>
          <p className="mb-2 truncate text-xs text-muted">{user.email}</p>
          <SignOutButton />
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex h-12 items-center gap-3 border-b border-border bg-bg px-4 md:px-8">
          <button onClick={() => setOpen(true)} className="text-muted hover:text-text md:hidden" aria-label="Open menu">
            <Icon name="menu" className="h-5 w-5" />
          </button>
          <Suspense>
            <PromptPath user={unixName(user.email)} />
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
    <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2 font-mono text-sm">
      {NAV.map((item) => {
        const active = isActive(path, item.href);
        const row = `flex items-center gap-2.5 rounded-md px-3 py-1.5 transition ${
          active && !item.children ? "bg-nav-active text-accent" : "text-muted hover:bg-white/[0.03] hover:text-text"
        }`;
        const heading = item.section && (
          <p className="px-3 pb-1 pt-4 text-[13px] text-muted/60 first:pt-1"># {item.section.toLowerCase()}</p>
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
              <div className="my-0.5 ml-[1.3rem] border-l border-border">
                {item.children.map((c) => {
                  const on = active && tab === c.key;
                  return (
                    <Link
                      key={c.key}
                      href={`${item.href}?tab=${c.key}`}
                      onClick={onNavigate}
                      aria-current={on ? "page" : undefined}
                      className={`-ml-px block border-l py-1 pl-4 pr-3 text-[13px] transition ${
                        on ? "border-accent text-accent" : "border-transparent text-muted hover:text-text"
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

/** The current page as a bash prompt in Ubuntu colours: green user@host, blue path. */
function PromptPath({ user }: { user: string }) {
  const path = usePathname();
  const tab = useSearchParams().get("tab");
  const dir = `~${path === "/" ? "" : path}${path === "/jobs" && tab ? `/${tab}` : ""}`;

  return (
    <p className="min-w-0 truncate font-mono text-sm">
      <span className="font-bold text-accent">{user}@job-radar</span>:<span className="font-bold text-info">{dir}</span>$
    </p>
  );
}
