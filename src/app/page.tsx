import { Suspense } from "react";
import { connection } from "next/server";
import { KeyBanner } from "@/components/KeyBanner";
import { TopBar } from "@/components/TopBar";
import { languageName } from "@/lib/languages";
import { getFamily } from "@/server/auth";
import { DEMO_FAMILY_ID } from "@/server/demo";
import * as places from "@/server/places";
import { isSarvamEnabled } from "@/server/sarvam";

/**
 * `/` — the main screen. A visitor with no session lands on the demo family (never a login wall).
 * Step 2 adds the reminder list, mic button and "Who am I?" switcher.
 */
export default function Home() {
  return (
    <>
      <TopBar />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6">
        <Suspense fallback={<HomeSkeleton />}>
          <FamilyHome familyId={DEMO_FAMILY_ID} />
        </Suspense>
      </main>
    </>
  );
}

async function FamilyHome({ familyId }: { familyId: string }) {
  await connection(); // request-time: the key and the family can change without a rebuild
  const [family, familyPlaces] = await Promise.all([getFamily(familyId), places.list(familyId)]);
  const voiceOn = isSarvamEnabled();

  return (
    <>
      {!voiceOn && <KeyBanner />}

      <section aria-labelledby="family-heading" className="flex flex-col gap-1">
        <h1 id="family-heading" className="text-title-lg text-ink">
          {family.name}
        </h1>
        <p className="text-body-md text-body">{family.homeTown}</p>
      </section>

      <section aria-labelledby="members-heading" className="rounded-xl border border-hairline bg-surface-card p-5">
        <h2 id="members-heading" className="text-title-sm text-ink">
          Family
        </h2>
        <ul className="mt-2 divide-y divide-hairline">
          {family.members.map((m) => (
            <li key={m.id} className="flex min-h-tap items-center justify-between gap-3 py-3">
              <span className="text-title-md text-ink">{m.name}</span>
              <span className="text-body-sm text-body">{languageName(m.language)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="places-heading" className="rounded-xl border border-hairline bg-surface-card p-5">
        <h2 id="places-heading" className="text-title-sm text-ink">
          Family places
        </h2>
        {familyPlaces.length === 0 ? (
          <p className="mt-2 text-body-md text-body">No places saved yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-hairline">
            {familyPlaces.map((p) => (
              <li key={p.id} className="flex min-h-tap items-center justify-between gap-3 py-3">
                <span className="text-title-md text-ink">{p.name}</span>
                <span className="num text-body-md text-body">{formatRadius(p.radiusM)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function formatRadius(m: number): string {
  return m >= 1000 ? `${(m / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })} km` : `${m} m`;
}

function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite" className="flex flex-col gap-6">
      <p className="text-body-md text-body">Loading your family…</p>
      <div className="h-40 rounded-xl border border-hairline bg-surface-soft" />
    </div>
  );
}
