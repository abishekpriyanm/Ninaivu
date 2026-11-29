import { Suspense } from "react";
import { connection } from "next/server";
import { FamilyBoard } from "@/components/FamilyBoard";
import { TopBar } from "@/components/TopBar";
import type { ReminderItem } from "@/lib/api";
import { currentMember, getFamily } from "@/server/auth";
import * as errands from "@/server/errands";
import * as places from "@/server/places";
import { isSarvamEnabled } from "@/server/sarvam";

function serializeReminder(r: errands.ReminderView): ReminderItem {
  return {
    ...r,
    snoozedUntil: r.snoozedUntil ? r.snoozedUntil.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

/**
 * `/` — the main screen. A visitor with no session lands on the demo family (never a login wall).
 */
export default function Home() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <FamilyHome />
    </Suspense>
  );
}

async function FamilyHome() {
  await connection();
  const member = await currentMember();
  if (!member) {
    return (
      <>
        <TopBar />
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6">
          <div className="rounded-xl border border-hairline bg-surface-card p-5">
            <h1 className="text-title-lg text-ink">Demo family not seeded</h1>
            <p className="mt-2 text-body-md text-body">
              Run <code className="num">npm run db:seed</code> to load the demo family.
            </p>
          </div>
        </main>
      </>
    );
  }

  const [family, familyPlaces, familyReminders] = await Promise.all([
    getFamily(member.familyId),
    places.list(member.familyId),
    errands.list(member.familyId),
  ]);
  const sarvamEnabled = isSarvamEnabled();

  return (
    <FamilyBoard
      family={family}
      initialMember={member}
      places={familyPlaces}
      initialReminders={familyReminders.map(serializeReminder)}
      sarvamEnabled={sarvamEnabled}
    />
  );
}

function HomeSkeleton() {
  return (
    <>
      <TopBar />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6">
        <div aria-busy="true" aria-live="polite" className="flex flex-col gap-6">
          <p className="text-body-md text-body">Loading your family…</p>
          <div className="h-40 rounded-xl border border-hairline bg-surface-soft" />
        </div>
      </main>
    </>
  );
}
