import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { TopBar } from "@/components/TopBar";
import { SpeakClient } from "@/components/voice/SpeakClient";
import { currentMember, getFamily } from "@/server/auth";
import * as places from "@/server/places";
import { isSarvamEnabled } from "@/server/sarvam";

type SpeakPageProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default function SpeakPage({ searchParams }: SpeakPageProps) {
  return (
    <>
      <TopBar>
        <Link
          href="/"
          className="inline-flex min-h-tap items-center px-2 text-button text-primary hover:text-primary-active"
        >
          Reminders
        </Link>
      </TopBar>
      <Suspense fallback={<SpeakSkeleton />}>
        <SpeakContent searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function SpeakContent({ searchParams }: SpeakPageProps) {
  await connection();
  const [member, params] = await Promise.all([currentMember(), searchParams]);
  if (!member) {
    return (
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6">
        <div className="rounded-xl border border-hairline bg-surface-card p-5">
          <h1 className="text-title-lg text-ink">Demo family not seeded</h1>
          <p className="mt-2 text-body-md text-body">
            Run <code className="num">npm run db:seed</code> to load the demo family.
          </p>
        </div>
      </main>
    );
  }

  const [family, familyPlaces] = await Promise.all([
    getFamily(member.familyId),
    places.list(member.familyId),
  ]);
  const autostart = params.autostart === "1";

  return (
    <SpeakClient
      member={member}
      familyName={family.name}
      homeTown={family.homeTown}
      members={family.members}
      initialPlaces={familyPlaces}
      sarvamEnabled={isSarvamEnabled()}
      autostart={autostart}
    />
  );
}

function SpeakSkeleton() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6">
      <div aria-busy="true" aria-live="polite" className="flex flex-col gap-6">
        <p className="text-body-md text-body">Loading voice recorder…</p>
        <div className="h-56 rounded-xl border border-hairline bg-surface-soft" />
      </div>
    </main>
  );
}
