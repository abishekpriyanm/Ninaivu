import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForms } from "@/components/auth/LoginForms";
import { TopBar } from "@/components/TopBar";
import { DEFAULT_DEMO_MEMBER_ID } from "@/server/demo";

export const metadata: Metadata = { title: "Log in · Ninaivu" };

/** Login lives behind the header link; `/` never requires it. */
export default function LoginPage() {
  return (
    <>
      <TopBar />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6">
        <div>
          <h1 className="text-title-lg text-ink">Welcome to Ninaivu</h1>
          <p className="mt-2 text-body-md text-body">
            Log in to share errands with your own family, or{" "}
            <Link href="/" className="text-primary underline underline-offset-2 hover:text-primary-active">
              go back home
            </Link>
            .
          </p>
        </div>
        <Suspense fallback={<p className="text-body-md text-body">Loading…</p>}>
          <LoginForms demoMemberId={DEFAULT_DEMO_MEMBER_ID} />
        </Suspense>
      </main>
    </>
  );
}
