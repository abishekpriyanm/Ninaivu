import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { JoinButton } from "@/components/auth/JoinButton";
import { card, ctaButton, secondaryButton } from "@/components/auth/styles";
import { TopBar } from "@/components/TopBar";
import { currentMember, invitePreview, type InvitePreview } from "@/server/auth";
import { NotFoundError } from "@/server/errors";

export const metadata: Metadata = { title: "Join a family · Ninaivu" };

/** /join/[token]: the invite link target. Visitors sign up (or log in) first and come back here. */
export default function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <>
      <TopBar />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6">
        <Suspense fallback={<p className="text-body-md text-body">Opening the invite…</p>}>
          <JoinContent params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function JoinContent({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;

  let invite: InvitePreview;
  try {
    invite = await invitePreview(token);
  } catch (err) {
    if (!(err instanceof NotFoundError)) throw err;
    return (
      <section className={card}>
        <h1 className="text-title-lg text-ink">This invite link doesn&apos;t work</h1>
        <p className="mt-2 text-body-md text-body">Ask the person who sent it for a new link.</p>
        <Link href="/" className={`${secondaryButton} mt-4`}>
          Go home
        </Link>
      </section>
    );
  }

  const member = await currentMember();
  const here = `/join/${encodeURIComponent(token)}`;
  const isAccount = member !== null && !member.isDemo;
  const alreadyIn = isAccount && member.familyId === invite.familyId;

  return (
    <section className={card} aria-labelledby="join-title">
      <p className="text-body-sm text-body">You&apos;re invited to</p>
      <h1 id="join-title" className="mt-1 text-title-lg text-ink">
        {invite.name}
      </h1>
      <p className="mt-2 text-body-md text-body">
        {invite.homeTown} · <span className="num">{invite.memberCount}</span>{" "}
        {invite.memberCount === 1 ? "member" : "members"}
      </p>

      <div className="mt-5 flex flex-col gap-3">
        {alreadyIn ? (
          <>
            <p className="text-body-md text-ink">You&apos;re already in this family.</p>
            <Link href="/" className={ctaButton}>
              See reminders
            </Link>
          </>
        ) : isAccount ? (
          <>
            <p className="text-body-md text-body">
              Joining moves you, {member.name}, into this family. You&apos;ll share its reminders.
            </p>
            <JoinButton token={token} familyName={invite.name} />
          </>
        ) : (
          <>
            <p className="text-body-md text-body">Sign up first, then you&apos;ll come back here to join.</p>
            <Link href={`/login?tab=signup&next=${encodeURIComponent(here)}`} className={ctaButton}>
              Sign up to join
            </Link>
            <Link href={`/login?next=${encodeURIComponent(here)}`} className={secondaryButton}>
              I have an account · Log in
            </Link>
          </>
        )}
      </div>
    </section>
  );
}
