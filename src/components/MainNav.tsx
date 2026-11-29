"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

type NavItem = { href: string; label: string; icon: React.ReactNode };

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** One icon family: 24px grid, 2px stroke, round caps (matches the mic glyph). */
const ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Reminders",
    icon: (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" {...stroke}>
        <path d="M9 6h11M9 12h11M9 18h11" />
        <path d="M4 6h.01M4 12h.01M4 18h.01" strokeWidth={3} />
      </svg>
    ),
  },
  {
    href: "/speak",
    label: "Speak",
    icon: (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" {...stroke}>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
    ),
  },
  {
    href: "/places",
    label: "Places",
    icon: (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" {...stroke}>
        <path d="M12 21s-7-6.1-7-11.5a7 7 0 0 1 14 0C19 14.9 12 21 12 21z" />
        <circle cx="12" cy="9.5" r="2.5" />
      </svg>
    ),
  },
  {
    href: "/family",
    label: "Family",
    icon: (
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" {...stroke}>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
        <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14a6.5 6.5 0 0 1 3 6" />
      </svg>
    ),
  },
];

function isActive(pathname: string | null, href: string) {
  if (pathname === null) return false;
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/** Desktop (≥ 640px): text links inside the top bar. */
function InlineLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Main" className="hidden items-center gap-1 sm:flex">
      {ITEMS.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex min-h-tap items-center rounded-pill px-3 text-nav-link transition-colors ${
              active ? "bg-surface-strong font-semibold text-ink" : "text-body hover:text-ink"
            } ${focus}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Phone (< 640px): fixed bottom tab bar, always in thumb reach. */
function BottomTabs({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-hairline bg-canvas pb-[env(safe-area-inset-bottom)] sm:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-4">
        {ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-tabbar flex-col items-center justify-center gap-1 text-nav-link transition-colors ${
                  active ? "font-semibold text-primary" : "text-body hover:text-ink"
                } ${focus} focus-visible:-outline-offset-4`}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// usePathname() is request data, so under cacheComponents it must sit inside <Suspense>
// or prerendering fails. The fallback is the same nav with no current page marked.
function InlineWithPath() {
  return <InlineLinks pathname={usePathname()} />;
}

function BottomWithPath() {
  return <BottomTabs pathname={usePathname()} />;
}

export function MainNavInline() {
  return (
    <Suspense fallback={<InlineLinks pathname={null} />}>
      <InlineWithPath />
    </Suspense>
  );
}

export function MainNavBottom() {
  return (
    <Suspense fallback={<BottomTabs pathname={null} />}>
      <BottomWithPath />
    </Suspense>
  );
}
