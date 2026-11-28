import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { TopBar } from "@/components/TopBar";
import { PlacesClient } from "@/components/places/PlacesClient";
import { currentMember, getFamily } from "@/server/auth";
import { DEFAULT_DEMO_MEMBER_ID, DEMO_FAMILY_ID } from "@/server/demo";
import * as places from "@/server/places";

export default function PlacesPage() {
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
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6">
        <Suspense fallback={<PlacesSkeleton />}>
          <PlacesContent />
        </Suspense>
      </main>
    </>
  );
}

async function resolveFamilyContext(): Promise<{ familyId: string; hasSession: boolean }> {
  try {
    const member = await currentMember();
    if (member) {
      return { familyId: member.familyId, hasSession: true };
    }
    return { familyId: DEMO_FAMILY_ID, hasSession: false };
  } catch (err) {
    // Allow rendering the demo family while auth is still being wired up in parallel.
    if (err instanceof Error && err.message === "not implemented") {
      return { familyId: DEMO_FAMILY_ID, hasSession: false };
    }
    throw err;
  }
}

async function PlacesContent() {
  await connection();
  const { familyId, hasSession } = await resolveFamilyContext();
  const [family, familyPlaces] = await Promise.all([
    getFamily(familyId),
    places.list(familyId),
  ]);

  return (
    <PlacesClient
      homeTown={family.homeTown}
      homeLat={family.homeLat}
      homeLng={family.homeLng}
      initialPlaces={familyPlaces}
      demoMemberId={hasSession ? null : DEFAULT_DEMO_MEMBER_ID}
    />
  );
}

function PlacesSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite" className="flex flex-col gap-6">
      <p className="text-body-md text-body">Loading places…</p>
      <div className="h-72 rounded-xl border border-hairline bg-surface-soft" />
    </div>
  );
}
