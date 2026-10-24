"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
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

/** What the sidebar's scope box shows: the main job type, like Neon's project and branch switcher. */
export type ShellScope = { title: string; detail: string };
/** The shell's one green action, chosen by the layout from what the user still needs. */
export type ShellAction = { label: string; href: string; icon: IconName };

/** Neon-console frame: one dark grey top bar and sidebar, the page on a black sheet inset beside them.
 *  On phones the sidebar is a drawer and the search moves into it. */
export function AppShell({ user, owner, scope, action, children }: {
  user: ShellUser;
  owner: OwnerLinks;
  scope: ShellScope;
  action: ShellAction;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <div className="min-h-screen bg-chrome">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 bg-chrome px-3 md:px-4">
        <button onClick={() => setOpen(true)} className="rounded p-1.5 text-muted hover:text-text md:hidden" aria-label="Open menu">
          <Icon name="menu" className="h-5 w-5" />
        </button>
        <Link href="/" className="flex shrink-0 items-center gap-2 md:w-52">
          <Logo />
          <span className="text-[15px] font-bold tracking-tight">Job Radar</span>
        </Link>
        <div className="hidden flex-1 justify-center lg:flex">
          <Suspense><FindBox onNavigate={close} /></Suspense>
        </div>
        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          <span className="hidden items-center gap-1 sm:flex"><OwnerIcons owner={owner} /></span>
          <Link href="/notifications" aria-label="Notifications" title="Notifications"
            className="inline-flex h-8 w-8 items-center justify-center rounded text-muted transition hover:bg-surface-2 hover:text-text">
            <Icon name="bell" className="h-4 w-4" />
          </Link>
          <UserMenu user={user} />
        </div>
      </header>

      <div className="md:flex">
        {open && <div className="fixed inset-0 z-40 bg-black/70 md:hidden" onClick={close} aria-hidden />}
        <aside
          className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-chrome px-3 pb-3 pt-3 transition-transform md:sticky md:top-14 md:z-0 md:h-[calc(100vh-3.5rem)] md:w-56 md:shrink-0 md:translate-x-0 md:pt-1 ${
            open ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="mb-3 flex items-center justify-between md:hidden">
            <span className="text-sm font-semibold">Menu</span>
            <button onClick={close} className="rounded p-1 text-muted hover:text-text" aria-label="Close menu">
              <Icon name="close" className="h-5 w-5" />
            </button>
          </div>
          <div className="mb-3 lg:hidden"><Suspense><FindBox onNavigate={close} /></Suspense></div>

          <Link href="/profile" onClick={close} title="Change your job search"
            className="group mb-3 flex items-center gap-2 rounded-md border border-border-strong bg-bg px-3 py-2 transition hover:border-[#666]">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs text-muted">{scope.detail}</span>
              <span className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold">
                <Icon name="radar" className="h-3.5 w-3.5 shrink-0 text-muted" />
                <span className="truncate">{scope.title}</span>
              </span>
            </span>
            <Icon name="chevronsUpDown" className="h-4 w-4 shrink-0 text-muted group-hover:text-text" />
          </Link>

          <Link href={action.href} onClick={close} className="btn-accent mb-4 w-full">
            <Icon name={action.icon} className="h-4 w-4" />{action.label}
          </Link>

          <Suspense fallback={<div className="flex-1" />}>
            <Nav onNavigate={close} />
          </Suspense>
        </aside>

        <main className="min-h-[calc(100vh-3.5rem)] min-w-0 flex-1 bg-bg md:rounded-tl-lg md:border-l md:border-t md:border-border">
          <div className="px-4 py-6 sm:px-8 md:py-8 lg:px-10">
            <div className="mx-auto max-w-[1240px]">{children}</div>
          </div>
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
          className="inline-flex h-8 w-8 items-center justify-center rounded text-muted transition hover:bg-surface-2 hover:text-text">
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
    <form onSubmit={submit} role="search" className="relative w-full lg:w-[440px]">
      <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input ref={ref} name="q" placeholder="Search jobs…" aria-label="Search jobs"
        className="h-9 w-full rounded border border-border-strong bg-bg pl-9 pr-10 text-sm outline-none transition placeholder:text-muted hover:border-[#555] focus:border-text" />
      <kbd className="kbd pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2">F</kbd>
    </form>
  );
}

function Nav({ onNavigate }: { onNavigate: () => void }) {
  const path = usePathname();

  return (
    <nav className="-mx-1 flex-1 overflow-y-auto px-1 text-sm" aria-label="Main">
      {NAV.map((item, idx) => {
        const active = isActive(path, item.href);
        return (
          <div key={item.href}>
            {item.section && idx > 0 && <div className="my-3 border-t border-border" />}
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={`mb-0.5 flex h-8 items-center gap-2.5 rounded px-2.5 transition ${
                active ? "bg-nav-active font-semibold text-white" : "text-muted hover:bg-surface-2 hover:text-text"
              }`}
            >
              <Icon name={item.icon} className="h-4 w-4 shrink-0" />
              {item.label}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}

/** Avatar and first name at the top right; opens a menu with the email, Job profile and Sign out. */
function UserMenu({ user }: { user: ShellUser }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // close on a click outside or Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const first = user.name.split(" ")[0] || user.email.split("@")[0];

  return (
    <div ref={ref} className="relative ml-1">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" aria-label="Account menu"
        className="flex h-8 items-center gap-2 rounded px-1.5 text-sm font-semibold transition hover:bg-surface-2">
        <Avatar user={user} className="h-6 w-6 text-[11px]" />
        <span className="hidden max-w-28 truncate sm:inline">{first}</span>
        <Icon name="chevronDown" className="h-3.5 w-3.5 text-muted" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-1.5 w-64 rounded-md border border-border-strong bg-surface p-1 shadow-2xl shadow-black">
          <div className="flex items-center gap-3 px-3 pb-2.5 pt-2">
            <Avatar user={user} className="h-9 w-9 text-sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <p className="truncate text-xs text-muted">{user.email}</p>
            </div>
          </div>
          <div className="border-t border-border pt-1">
            <Link href="/profile" onClick={() => setOpen(false)} className="flex h-8 items-center gap-2 rounded px-3 text-sm text-muted hover:bg-surface-2 hover:text-text">
              <Icon name="user" className="h-4 w-4" />Job profile
            </Link>
            <SignOutButton />
          </div>
        </div>
      )}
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
