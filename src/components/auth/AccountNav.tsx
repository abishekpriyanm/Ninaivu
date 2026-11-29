"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ActiveMember } from "@/lib/api";
import { fetchFamily, logOut } from "./client";
import { textButton } from "./styles";

/**
 * Right side of the top bar: "Family" link, then "Log in" for visitors and demo members,
 * or the member's name + "Log out" for real accounts.
 */
export function AccountNav() {
  const router = useRouter();
  const [member, setMember] = useState<ActiveMember | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchFamily(ctrl.signal)
      .then((data) => setMember(data.member))
      .catch(() => setMember(null));
    return () => ctrl.abort();
  }, []);

  const handleLogOut = async () => {
    setLeaving(true);
    try {
      await logOut();
      setMember(null);
      router.push("/");
      router.refresh();
    } finally {
      setLeaving(false);
    }
  };

  const account = member && !member.isDemo ? member : null;

  return (
    <>
      <Link href="/family" className={textButton}>
        Family
      </Link>
      {account ? (
        <>
          <span className="max-w-24 truncate text-body-sm text-ink sm:max-w-40" title={account.name}>
            {account.name}
          </span>
          <button type="button" onClick={handleLogOut} disabled={leaving} className={`${textButton} disabled:opacity-60`}>
            Log out
          </button>
        </>
      ) : (
        <Link href="/login" className={textButton}>
          Log in
        </Link>
      )}
    </>
  );
}
