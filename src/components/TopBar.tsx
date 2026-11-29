import Link from "next/link";
import { AccountNav } from "./auth/AccountNav";
import { MainNavBottom, MainNavInline } from "./MainNav";

/**
 * top-nav-light: 64px. Wordmark left; on desktop the main links sit beside it,
 * on phones they move to a bottom tab bar. `children` (the demo "I am" switcher)
 * sits before the account link.
 */
export function TopBar({ children }: { children?: React.ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-hairline bg-canvas">
        <div className="mx-auto flex h-nav max-w-3xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-4">
            <Link
              href="/"
              aria-label="Ninaivu home"
              className="flex min-h-tap shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="flex items-baseline gap-2">
                <span className="text-title-md font-bold tracking-tight text-primary">Ninaivu</span>
                <span className="hidden text-body-sm text-body md:inline" lang="ta">
                  நினைவு
                </span>
              </span>
            </Link>
            <MainNavInline />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {children}
            <AccountNav />
          </div>
        </div>
      </header>
      <MainNavBottom />
    </>
  );
}
