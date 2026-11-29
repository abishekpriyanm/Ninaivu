"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage, joinFamily } from "./client";
import { ctaButton, errorText } from "./styles";

export function JoinButton({ token, familyName }: { token: string; familyName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const join = async () => {
    setBusy(true);
    setError(null);
    try {
      await joinFamily(token);
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" onClick={join} disabled={busy} className={ctaButton}>
        {busy ? "Joining…" : `Join ${familyName}`}
      </button>
      <p aria-live="polite" className={`${errorText} min-h-6`}>
        {error}
      </p>
    </>
  );
}
