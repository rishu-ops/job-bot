"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { JOB_TABS } from "@/lib/types";
import type { OwnerLinks } from "@/lib/owner";
import { BrandIcon, Icon, Logo, type IconName } from "./icons";
import { SignOutButton } from "./sign-out-button";

type NavItem = { href: string; label: string; icon: IconName; section?: string };

const NAV: NavItem[] = [
  { href: "/", label: "Overview", icon: "dashboard", section: "main" },
  { href: "/jobs", label: "Jobs", icon: "briefcase" },
  { href: "/posts", label: "LinkedIn posts", icon: "megaphone" },
  { href: "/profile", label: "Job profile", icon: "user", section: "settings" },
  { href: "/notifications", label: "Notifications", icon: "bell" },
  { href: "/email", label: "Email to HR", icon: "mail" },
  { href: "/keys", label: "API keys & usage", icon: "key" },
];

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));
const pageLabel = (path: string) => NAV.find((n) => isActive(path, n.href))?.label ?? "Overview";

/** Vercel-style dashboard frame: sidebar (team row, Find box, nav, user menu) and a top bar. On phones the sidebar is a drawer. */
export function AppShell({ user, owner, children }: {
  user: ShellUser;
  owner: OwnerLinks;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const first = user.name.split(" ")[0] || user.email.split("@")[0];

  return (
    <div className="min-h-screen md:flex">
      {open && <div className="fixed inset-0 z-30 bg-black/70 md:hidden" onClick={close} aria-hidden />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-border bg-sidebar transition-transform md:sticky md:top-0 md:h-screen md:shrink-0 md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center gap-2.5 px-4">
          <Logo />
          <p className="truncate text-sm font-semibold">{first}&apos;s jobs</p>
          <button onClick={close} className="ml-auto text-muted hover:text-text md:hidden" aria-label="Close menu">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        <Suspense fallback={<div className="flex-1" />}>
          <FindBox onNavigate={close} />
          <Nav onNavigate={close} />
        </Suspense>

        <UserMenu user={user} />
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border bg-bg px-5 sm:px-8 lg:px-12 xl:px-16">
          <div className="flex min-w-0 items-center gap-3">
            <button onClick={() => setOpen(true)} className="text-muted hover:text-text md:hidden" aria-label="Open menu">
              <Icon name="menu" className="h-5 w-5" />
            </button>
          </div>
          <Suspense>
            <PageTitle />
          </Suspense>
          <div className="flex items-center justify-end gap-1">
            <OwnerIcons owner={owner} />
            <span className="mx-1.5 h-5 w-px bg-border" aria-hidden />
            <Link href="/notifications" aria-label="Notifications" title="Notifications"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted transition hover:bg-surface-2 hover:text-text">
              <Icon name="bell" className="h-4 w-4" />
            </Link>
          </div>
        </header>
        <main className="px-5 py-6 sm:px-8 md:py-10 lg:px-12 xl:px-16">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}

/** The site owner's LinkedIn, GitHub and portfolio as icon links (each only when set). */
function OwnerIcons({ owner }: { owner: OwnerLinks }) {
  const links = [
    { href: owner.linkedin, label: "LinkedIn", icon: <BrandIcon name="linkedin" /> },
    { href: owner.github, label: "GitHub", icon: <BrandIcon name="github" /> },
    { href: owner.portfolio, label: "Portfolio", icon: <Icon name="globe" /> },
  ].filter((l) => l.href);
  return (
    <>
      {links.map((l) => (
        <a key={l.label} href={l.href} target="_blank" rel="noreferrer" aria-label={`${l.label} (opens in a new tab)`} title={l.label}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted transition hover:bg-surface-2 hover:text-text">
          {l.icon}
        </a>
      ))}
    </>
  );
}

/** "Find" box: searches jobs. Press F anywhere (outside a text field) to focus it. */
function FindBox({ onNavigate }: { onNavigate: () => void }) {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key.toLowerCase() !== "f" || e.metaKey || e.ctrlKey || e.altKey || t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      e.preventDefault();
      ref.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
    router.push(q ? `/jobs?${new URLSearchParams({ q })}` : "/jobs");
    ref.current?.blur();
    onNavigate();
  };

  return (
    <form onSubmit={submit} className="relative px-3 pb-2">
      <Icon name="search" className="pointer-events-none absolute left-6 top-1/2 h-4 w-4 -translate-y-[calc(50%+4px)] text-muted" />
      <input ref={ref} name="q" placeholder="Find…" aria-label="Find jobs"
        className="h-9 w-full rounded-md border border-border bg-surface pl-9 pr-9 text-sm outline-none transition placeholder:text-muted hover:border-border-strong focus:border-muted" />
      <kbd className="kbd pointer-events-none absolute right-5 top-1/2 -translate-y-[calc(50%+4px)]">F</kbd>
    </form>
  );
}

function Nav({ onNavigate }: { onNavigate: () => void }) {
  const path = usePathname();

  return (
    <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-1 text-sm">
      {NAV.map((item, idx) => {
        const active = isActive(path, item.href);
        return (
          <div key={item.href}>
            {item.section && idx > 0 && <div className="my-2 border-t border-border" />}
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={`flex h-9 items-center gap-2.5 rounded-md px-3 font-medium transition ${
                active ? "bg-nav-active text-white" : "text-muted hover:bg-surface-2/70 hover:text-text"
              }`}
            >
              <Icon name={item.icon} />
              {item.label}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}

/** Avatar + name at the bottom; the "…" button opens a small menu with the email and Sign out. */
function UserMenu({ user }: { user: ShellUser }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative border-t border-border px-4 py-3">
      {open && (
        <div className="absolute inset-x-3 bottom-full mb-2 rounded-lg border border-border bg-surface p-1 shadow-2xl shadow-black">
          <div className="flex items-center gap-3 px-3 pb-2.5 pt-2">
            <Avatar user={user} className="h-9 w-9 text-sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <p className="truncate text-xs text-muted">{user.email}</p>
            </div>
          </div>
          <div className="border-t border-border pt-1">
            <Link href="/profile" onClick={() => setOpen(false)} className="flex h-8 items-center gap-2 rounded-md px-3 text-sm text-muted hover:bg-surface-2 hover:text-text">
              <Icon name="user" className="h-4 w-4" />Job profile
            </Link>
            <SignOutButton />
          </div>
        </div>
      )}
      <div className="flex items-center gap-2.5">
        <Avatar user={user} className="h-7 w-7 text-xs" />
        <p className="min-w-0 flex-1 truncate text-sm font-medium">{user.name || user.email}</p>
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Account menu"
          className="flex h-7 w-7 items-center justify-center rounded-full border border-border text-muted hover:border-border-strong hover:text-text">
          <Icon name="more" className="h-4 w-4" strokeWidth={3} />
        </button>
      </div>
    </div>
  );
}

type ShellUser = { name: string; email: string; image: string | null };

/** The Google profile photo, or the first letter when there is none (or it fails to load). */
function Avatar({ user, className }: { user: ShellUser; className: string }) {
  const [failed, setFailed] = useState(false);
  if (user.image && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small Google avatar; no-referrer or Google may refuse it
      <img src={user.image} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)}
        className={`${className} shrink-0 rounded-full object-cover ring-1 ring-border-strong`} />
    );
  }
  return (
    <span className={`${className} flex shrink-0 items-center justify-center rounded-full bg-surface-2 font-semibold text-text ring-1 ring-border-strong`} aria-hidden>
      {(user.name || user.email)[0]?.toUpperCase()}
    </span>
  );
}

/** Centered title in the top bar, e.g. "Overview" or "Jobs · Applied". */
function PageTitle() {
  const path = usePathname();
  const tab = useSearchParams().get("tab");
  const sub = path === "/jobs" && tab ? JOB_TABS.find((t) => t.key === tab)?.label : null;
  return (
    <p className="truncate text-center text-sm font-medium">
      {pageLabel(path)}
      {sub && <span className="text-muted"> · {sub}</span>}
    </p>
  );
}
