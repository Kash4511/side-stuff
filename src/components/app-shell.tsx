"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Habit, Profile } from "@/lib/types";
import { AlarmClock } from "@/components/alarm-clock";
import { ThemeToggle } from "@/components/theme-toggle";

const LINKS = [
  { href: "/", label: "Today" },
  { href: "/stats", label: "Stats" },
  { href: "/friends", label: "Friends" },
  { href: "/leaderboard", label: "Ranks" },
  { href: "/plan", label: "Plan" },
];

export function AppShell({
  profile,
  habits,
  exam,
  requests = 0,
  children,
}: {
  profile: Profile;
  habits: Habit[];
  exam: boolean;
  requests?: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line/80 bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-[1600px] items-center gap-2 px-3 sm:gap-3 sm:px-5">
          <Link href="/" className="serif text-2xl tracking-tight text-ink">
            Streaks
          </Link>
          <nav className="ml-4 hidden items-center gap-1 md:flex">
            {LINKS.map((link) => (
              <NavLink key={link.href} href={link.href} pathname={pathname} label={link.label} count={link.href === "/friends" ? requests : 0} />
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/settings"
              aria-current={pathname.startsWith("/settings") ? "page" : undefined}
              className={`inline-flex h-12 items-center gap-2 rounded-full border px-3 text-sm font-medium sm:px-4 ${
                pathname.startsWith("/settings")
                  ? "border-moss bg-moss-soft text-moss-strong"
                  : "border-line bg-card text-ink"
              }`}
            >
              <GearIcon />
              Settings
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1600px] px-3 pb-28 pt-4 sm:px-5 sm:pt-5 md:pb-16">{children}</main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 backdrop-blur md:hidden">
        <ul className="mx-auto flex max-w-lg justify-between px-2 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1">
          {LINKS.map((link) => {
            const active = isActive(pathname, link.href);
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className={`flex min-h-12 min-w-14 flex-col items-center justify-center rounded-2xl px-2 text-xs ${
                    active ? "text-moss" : "text-muted"
                  }`}
                  aria-current={active ? "page" : undefined}
                >
                  <NavLabel label={link.label} count={link.href === "/friends" ? requests : 0} />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <AlarmClock profile={profile} habits={habits} exam={exam} />
    </div>
  );
}

function NavLink({
  href,
  pathname,
  label,
  count = 0,
}: {
  href: string;
  pathname: string;
  label: string;
  count?: number;
}) {
  const active = isActive(pathname, href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`rounded-full px-3 py-2 text-sm ${active ? "bg-moss-soft text-moss-strong" : "text-muted hover:text-ink"}`}
    >
      <NavLabel label={label} count={count} />
    </Link>
  );
}

function NavLabel({ label, count }: { label: string; count: number }) {
  return (
    <span className="relative inline-flex">
      {label}
      {count > 0 ? (
        <span className="absolute -right-3 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#dc2626] px-1 text-[10px] font-semibold leading-none text-white">
          {count > 9 ? "9+" : count}
        </span>
      ) : null}
    </span>
  );
}

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function GearIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="12" r="3" />
      <path
        strokeLinecap="round"
        d="M12 3.5v2.2M12 18.3V20.5M3.5 12h2.2M18.3 12H20.5M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18"
      />
    </svg>
  );
}
