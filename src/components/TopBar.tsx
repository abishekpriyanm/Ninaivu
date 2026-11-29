import Link from "next/link";
import { AccountNav } from "./auth/AccountNav";

/**
 * top-nav-light: 64px, wordmark left, actions right.
 * `children` (e.g. the demo "Who am I?" switcher) sit before the Family / Log in links.
 */
export function TopBar({ children }: { children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-10 border-b border-hairline bg-canvas">
      <div className="mx-auto flex h-nav max-w-xl items-center justify-between gap-2 px-4">
        <Link href="/" className="flex min-h-tap shrink-0 items-baseline gap-2" aria-label="Ninaivu home">
          <span className="text-title-md font-bold tracking-tight text-primary">Ninaivu</span>
          <span className="hidden text-body-sm text-body sm:inline" lang="ta">
            நினைவு
          </span>
        </Link>
        <nav aria-label="Account" className="flex min-w-0 items-center gap-1 text-nav-link">
          {children}
          <AccountNav />
        </nav>
      </div>
    </header>
  );
}
