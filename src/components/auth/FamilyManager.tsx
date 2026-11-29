"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";
import type { FamilySummary } from "@/lib/api";
import { languageName } from "@/lib/languages";
import { createFamily, errorMessage, fetchInvite, searchPlaces, type PlaceHit } from "./client";
import { card, ctaButton, errorText, fieldLabel, searchInput, secondaryButton, textButton, textInput } from "./styles";

type Props = {
  family: FamilySummary;
  memberId: string;
  /** Signed-up member (not a demo visitor): may create families and invite. */
  isAccount: boolean;
};

/** /family: who's in the family, the home town, invite link + WhatsApp, and starting a new family. */
export function FamilyManager({ family, memberId, isAccount }: Props) {
  const ids = useId();
  const startOpen = isAccount && family.members.length === 1;
  const [creating, setCreating] = useState(startOpen);

  return (
    <div className="flex flex-col gap-6">
      <section className={card} aria-labelledby={`${ids}-family`}>
        <p className="text-body-sm text-body">Your family</p>
        <h1 id={`${ids}-family`} className="mt-1 text-title-lg text-ink">
          {family.name}
        </h1>
        <p className="mt-2 text-body-md text-body">
          Home town: <span className="text-ink">{family.homeTown}</span>
        </p>

        <h2 className="mt-5 text-title-sm text-ink">
          Members <span className="num text-body">({family.members.length})</span>
        </h2>
        <ul className="mt-2 flex flex-col divide-y divide-hairline-soft">
          {family.members.map((m) => (
            <li key={m.id} className="flex min-h-tap items-center justify-between gap-3 py-2 text-title-md font-normal text-ink">
              <span>
                {m.name}
                {m.id === memberId && <span className="ml-2 text-body-sm text-body">(you)</span>}
              </span>
              <span className="text-body-sm text-body">{languageName(m.language)}</span>
            </li>
          ))}
        </ul>
      </section>

      {isAccount ? (
        <InviteCard familyName={family.name} />
      ) : (
        <section className={card}>
          <h2 className="text-title-md text-ink">Make your own family</h2>
          <p className="mt-1 text-body-md text-body">
            This is the demo family. Sign up to start your own family and invite people with a link.
          </p>
          <Link href="/login?tab=signup" className={`${ctaButton} mt-4`}>
            Sign up
          </Link>
        </section>
      )}

      {isAccount &&
        (creating ? (
          <NewFamilyForm onCancel={family.members.length > 1 ? () => setCreating(false) : undefined} />
        ) : (
          <button type="button" className={secondaryButton} onClick={() => setCreating(true)}>
            Start a new family
          </button>
        ))}
    </div>
  );
}

function InviteCard({ familyName }: { familyName: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);

  const getLink = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetchInvite();
      setUrl(res.url);
    } catch (err) {
      setStatus({ text: errorMessage(err), error: true });
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setStatus({ text: "Link copied." });
    } catch {
      setStatus({ text: "Couldn't copy. Select the link and copy it.", error: true });
    }
  };

  const whatsapp = url ? `https://wa.me/?text=${encodeURIComponent(`Join our family on Ninaivu: ${url}`)}` : null;

  return (
    <section className={card} aria-label="Invite">
      <h2 className="text-title-md text-ink">Invite family members</h2>
      <p className="mt-1 text-body-md text-body">Anyone with the link can join {familyName}.</p>
      {!url ? (
        <button type="button" onClick={getLink} disabled={busy} className={`${ctaButton} mt-4`}>
          {busy ? "Getting link…" : "Invite with a link"}
        </button>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          <label className="sr-only" htmlFor="invite-url">
            Invite link
          </label>
          <input
            id="invite-url"
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            className={`${textInput} text-body-sm`}
          />
          <a href={whatsapp ?? "#"} target="_blank" rel="noopener noreferrer" className={ctaButton}>
            Share on WhatsApp
          </a>
          <button type="button" onClick={copy} className={secondaryButton}>
            Copy link
          </button>
        </div>
      )}
      <p aria-live="polite" className={`mt-3 min-h-6 text-body-sm ${status?.error ? "text-semantic-down" : "text-ink"}`}>
        {status?.text}
      </p>
    </section>
  );
}

function NewFamilyForm({ onCancel }: { onCancel?: () => void }) {
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [town, setTown] = useState<PlaceHit | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Debounced home-town search through our own proxy (cached, rate-limited server side).
  useEffect(() => {
    const q = query.trim();
    if (town || q.length < 2) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const res = await searchPlaces(q, ctrl.signal);
        setHits(res.results.slice(0, 5));
      } catch (err) {
        if (!ctrl.signal.aborted) setSearchError(errorMessage(err, "Search isn't working right now."));
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, 500);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, town]);

  const visibleHits = town || query.trim().length < 2 ? [] : hits;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Give your family a name.");
    if (!town) return setError("Pick your home town from the list.");
    setBusy(true);
    setError(null);
    try {
      await createFamily({ name: name.trim(), homeTown: town.name, homeLat: town.lat, homeLng: town.lng });
      router.refresh();
      onCancel?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={card} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-title-md text-ink">
        Start a new family
      </h2>
      <p className="mt-1 text-body-md text-body">You&apos;ll move into it and can then invite the others.</p>
      <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-name`} className={fieldLabel}>
            Family name
          </label>
          <input
            id={`${id}-name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            placeholder="e.g. Kumar family"
            className={textInput}
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-town`} className={fieldLabel}>
            Home town
          </label>
          {town ? (
            <div className="flex min-h-tap items-center justify-between gap-3 rounded-md border border-hairline px-4 py-2">
              <span className="text-body-md text-ink">{town.displayName}</span>
              <button
                type="button"
                className={textButton}
                onClick={() => {
                  setTown(null);
                  setQuery("");
                }}
              >
                Change
              </button>
            </div>
          ) : (
            <>
              <input
                id={`${id}-town`}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search a town or city"
                autoComplete="off"
                aria-describedby={`${id}-town-status`}
                className={searchInput}
              />
              <p id={`${id}-town-status`} aria-live="polite" className="text-body-sm text-body">
                {searching ? "Searching…" : null}
                {!searching && searchError && <span className="text-semantic-down">{searchError}</span>}
              </p>
              {visibleHits.length > 0 && (
                <ul className="flex flex-col gap-2" aria-label="Matching places">
                  {visibleHits.map((h) => (
                    <li key={h.osmId}>
                      <button
                        type="button"
                        onClick={() => setTown(h)}
                        className="min-h-tap w-full rounded-md border border-hairline bg-canvas px-4 py-2 text-left text-body-md text-ink hover:bg-surface-soft focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        <span className="block text-title-sm">{h.name}</span>
                        <span className="block text-body-sm text-body">{h.displayName}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-caption text-body">Search by OpenStreetMap</p>
            </>
          )}
        </div>

        <button type="submit" disabled={busy} className={ctaButton}>
          {busy ? "Creating…" : "Create family"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className={secondaryButton}>
            Cancel
          </button>
        )}
        <p aria-live="polite" className={`${errorText} min-h-6`}>
          {error}
        </p>
      </form>
    </section>
  );
}
