import Link from "next/link";

/** top-nav-light: 64px, wordmark left, actions right. */
export function TopBar({ children }: { children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-10 border-b border-hairline bg-canvas">
      <div className="mx-auto flex h-nav max-w-xl items-center justify-between gap-4 px-4">
        <Link href="/" className="flex min-h-tap items-baseline gap-2" aria-label="Ninaivu home">
          <span className="text-title-md font-bold tracking-tight text-primary">Ninaivu</span>
          <span className="text-body-sm text-body" lang="ta">
            நினைவு
          </span>
        </Link>
        <nav className="flex items-center gap-2 text-nav-link">
          {children}
          <Link
            href="/login"
            className="inline-flex min-h-tap items-center px-2 text-button text-primary hover:text-primary-active"
          >
            Log in
          </Link>
        </nav>
      </div>
    </header>
  );
}
