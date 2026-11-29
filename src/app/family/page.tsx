import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { FamilyManager } from "@/components/auth/FamilyManager";
import { TopBar } from "@/components/TopBar";
import { currentMember, getFamily } from "@/server/auth";

export const metadata: Metadata = { title: "Family · Ninaivu" };

export default function FamilyPage() {
  return (
    <>
      <TopBar />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6">
        <Suspense fallback={<p className="text-body-md text-body">Loading your family…</p>}>
          <FamilyContent />
        </Suspense>
      </main>
    </>
  );
}

async function FamilyContent() {
  await connection();
  const member = await currentMember();
  if (!member) {
    return <p className="text-body-md text-body">No family to show yet.</p>;
  }
  const family = await getFamily(member.familyId);
  return <FamilyManager family={family} memberId={member.id} isAccount={!member.isDemo} />;
}
