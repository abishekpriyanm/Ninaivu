"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import {
  acceptReminder,
  ApiClientError,
  completeReminder,
  declineReminder,
  fetchReminders,
  simulateArrival,
  switchDemoMember,
  type ActiveMember,
  type ArrivalAlertItem,
  type FamilySummary,
  type PlaceItem,
  type ReminderItem,
} from "@/lib/api";
import { languageName } from "@/lib/languages";
import { POLL_INTERVAL_MS, useVisibilityPoll } from "@/lib/poll";
import { AlertSheet } from "./AlertSheet";
import { ErrandForm } from "./ErrandForm";
import { KeyBanner } from "./KeyBanner";
import { LocationTracker } from "./LocationTracker";
import { MicButton } from "./MicButton";
import { PersonSwitcher } from "./PersonSwitcher";
import { ReminderCard } from "./ReminderCard";
import { SimulateArrivalBar } from "./SimulateArrivalBar";
import { TopBar } from "./TopBar";
import { EnableVoiceButton } from "./voice/EnableVoiceButton";

type FamilyBoardProps = {
  family: FamilySummary;
  initialMember: ActiveMember;
  places: PlaceItem[];
  initialReminders: ReminderItem[];
  sarvamEnabled: boolean;
};

function formatRadius(m: number): string {
  return m >= 1000 ? `${(m / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })} km` : `${m} m`;
}

function acceptedByNameFromError(err: ApiClientError): string | null {
  const acceptedBy = err.details?.acceptedBy as { name?: unknown } | null | undefined;
  return acceptedBy && typeof acceptedBy.name === "string" ? acceptedBy.name : null;
}

/**
 * Interactive family home screen on `/`.
 * Handles person switching, typed errand creation, 3 s visibility-paused polling,
 * simulated arrival alerts, and Accept / Done / Decline actions.
 */
export function FamilyBoard({
  family,
  initialMember,
  places,
  initialReminders,
  sarvamEnabled,
}: FamilyBoardProps) {
  const router = useRouter();

  const [activeMember, setActiveMember] = useState<ActiveMember>(initialMember);
  const [reminders, setReminders] = useState<ReminderItem[]>(initialReminders);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>(() => places[0]?.id ?? "");
  const [alerts, setAlerts] = useState<ArrivalAlertItem[]>([]);
  const [conflictWinner, setConflictWinner] = useState<{ reminderId: string; name: string } | null>(null);
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [statusTone, setStatusTone] = useState<"neutral" | "error">("neutral");

  const [switchingMember, setSwitchingMember] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [pendingReminderId, setPendingReminderId] = useState<string | null>(null);

  const announce = useCallback((message: string, tone: "neutral" | "error" = "neutral") => {
    setStatusMessage(message);
    setStatusTone(tone);
  }, []);

  const refreshReminders = useCallback(async (signal?: AbortSignal) => {
    const latest = await fetchReminders(signal);
    setReminders(latest);
  }, []);

  useVisibilityPoll(
    useCallback(
      async (signal) => {
        await refreshReminders(signal);
      },
      [refreshReminders],
    ),
    POLL_INTERVAL_MS,
    true,
  );

  const upsertReminder = useCallback((updated: ReminderItem) => {
    setReminders((prev) => {
      const idx = prev.findIndex((r) => r.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  const handleSwitchMember = async (memberId: string) => {
    if (memberId === activeMember.id || switchingMember) return;
    setSwitchingMember(true);
    try {
      const nextMember = await switchDemoMember(memberId);
      setActiveMember(nextMember);
      setAlerts([]);
      setConflictWinner(null);
      setAlertFeedback(null);
      announce(`Viewing as ${nextMember.name}.`);
      await refreshReminders();
      router.refresh();
    } catch (err) {
      announce(err instanceof ApiClientError ? err.message : "Could not switch member.", "error");
    } finally {
      setSwitchingMember(false);
    }
  };

  const handleCreated = (created: ReminderItem) => {
    upsertReminder(created);
    setIsFormOpen(false);
    announce(`Added reminder: ${created.task} at ${created.place.name}.`);
  };

  const handleAccept = async (reminderId: string, fromAlert = false) => {
    setPendingReminderId(reminderId);
    try {
      const updated = await acceptReminder(reminderId);
      upsertReminder(updated);
      setConflictWinner(null);
      const msg = `${updated.acceptedBy?.name ?? activeMember.name} is getting it.`;
      announce(msg);
      if (fromAlert) {
        setAlertFeedback(msg);
        setAlerts((prev) => prev.slice(1));
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        const winnerName = acceptedByNameFromError(err);
        if (winnerName) {
          setConflictWinner({ reminderId, name: winnerName });
        }
        const msg = winnerName ? `${winnerName} is getting it` : err.message;
        announce(msg, "error");
        if (fromAlert) setAlertFeedback(msg);
        await refreshReminders().catch(() => {});
      } else {
        const msg = err instanceof ApiClientError ? err.message : "Could not accept reminder.";
        announce(msg, "error");
        if (fromAlert) setAlertFeedback(msg);
      }
    } finally {
      setPendingReminderId(null);
    }
  };

  const handleDone = async (reminderId: string, fromAlert = false) => {
    setPendingReminderId(reminderId);
    try {
      const updated = await completeReminder(reminderId);
      upsertReminder(updated);
      const msg = `Marked "${updated.task}" as done.`;
      announce(msg);
      if (fromAlert) {
        setAlertFeedback(msg);
        setAlerts((prev) => prev.slice(1));
      }
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "Could not mark reminder done.";
      announce(msg, "error");
      if (fromAlert) setAlertFeedback(msg);
      await refreshReminders().catch(() => {});
    } finally {
      setPendingReminderId(null);
    }
  };

  const handleDecline = async (reminderId: string) => {
    setPendingReminderId(reminderId);
    try {
      const updated = await declineReminder(reminderId);
      upsertReminder(updated);
      announce(
        updated.status === "OPEN"
          ? `Returned "${updated.task}" to the family list.`
          : `Declined "${updated.task}".`,
      );
    } catch (err) {
      announce(err instanceof ApiClientError ? err.message : "Could not update reminder.", "error");
      await refreshReminders().catch(() => {});
    } finally {
      setPendingReminderId(null);
    }
  };

  const handleSimulateArrival = async () => {
    if (!selectedPlaceId || simulating) return;
    setSimulating(true);
    setConflictWinner(null);
    setAlertFeedback(null);
    try {
      const nextAlerts = await simulateArrival(selectedPlaceId);
      await refreshReminders().catch(() => {});
      const placeName = places.find((p) => p.id === selectedPlaceId)?.name ?? "that place";
      if (nextAlerts.length > 0) {
        setAlerts(nextAlerts);
        announce(`Arrival alert at ${nextAlerts[0].placeName}: ${nextAlerts[0].task}`);
      } else {
        announce(`No open reminders due for ${activeMember.name} at ${placeName} right now.`);
      }
    } catch (err) {
      announce(err instanceof ApiClientError ? err.message : "Could not simulate arrival.", "error");
    } finally {
      setSimulating(false);
    }
  };

  const handleTrackedAlerts = useCallback(
    (next: ArrivalAlertItem[]) => {
      if (next.length === 0) return;
      setConflictWinner(null);
      setAlertFeedback(null);
      setAlerts(next);
      announce(`Arrival alert at ${next[0].placeName}: ${next[0].task}`);
      void refreshReminders().catch(() => {});
    },
    [announce, refreshReminders],
  );

  const handleVoiceReminder = (updated: ReminderItem) => {
    upsertReminder(updated);
    setConflictWinner(null);
    if (updated.status === "ACCEPTED") announce(`${updated.acceptedBy?.name ?? activeMember.name} is getting it.`);
    else if (updated.status === "DONE") announce(`Marked "${updated.task}" as done.`);
  };

  const handleVoiceConflict = (reminderId: string, winnerName: string) => {
    setConflictWinner({ reminderId, name: winnerName });
    announce(`${winnerName} is getting it`, "error");
    void refreshReminders().catch(() => {});
  };

  const handleDismissAlerts = () => {
    setAlerts((prev) => prev.slice(1));
    setConflictWinner(null);
    setAlertFeedback(null);
  };

  return (
    <>
      <TopBar>
        <PersonSwitcher
          members={family.members}
          currentMemberId={activeMember.id}
          pending={switchingMember}
          onSwitch={handleSwitchMember}
        />
      </TopBar>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-6">
        {!sarvamEnabled && (
          <KeyBanner
            action={
              !isFormOpen ? (
                <button
                  type="button"
                  onClick={() => setIsFormOpen(true)}
                  className="min-h-tap shrink-0 px-2 text-button text-primary hover:text-primary-active focus-visible:outline-2 focus-visible:outline-primary"
                >
                  Type errand
                </button>
              ) : undefined
            }
          />
        )}

        <section aria-labelledby="family-heading" className="flex flex-col gap-1">
          <h1 id="family-heading" className="text-title-lg text-ink">
            {family.name}
          </h1>
          <p className="text-body-md text-body">
            {family.homeTown} · Acting as{" "}
            <strong className="font-semibold text-ink">{activeMember.name}</strong>{" "}
            <span>({languageName(activeMember.language)})</span>
          </p>
        </section>

        <div
          aria-live="polite"
          className={
            statusMessage
              ? `rounded-lg bg-surface-strong px-4 py-3 text-body-md ${
                  statusTone === "error" ? "text-semantic-down" : "text-ink"
                }`
              : "sr-only"
          }
        >
          {statusMessage}
        </div>

        <div className="flex flex-col items-center rounded-xl border border-hairline bg-surface-card px-5 py-6">
          <MicButton voiceOn={sarvamEnabled} onOpenTypedForm={() => setIsFormOpen(true)} />
        </div>

        {isFormOpen && (
          <ErrandForm
            places={places}
            members={family.members}
            onClose={() => setIsFormOpen(false)}
            onCreated={handleCreated}
            onError={(msg) => announce(msg, "error")}
          />
        )}

        <section aria-labelledby="reminders-heading" className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 id="reminders-heading" className="text-title-md text-ink">
              Family reminders
            </h2>
            {!isFormOpen && (
              <button
                type="button"
                onClick={() => setIsFormOpen(true)}
                className="min-h-tap rounded-pill bg-surface-strong px-4 text-button text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                + Type errand
              </button>
            )}
          </div>

          {reminders.length === 0 ? (
            <div className="rounded-xl border border-hairline bg-surface-card p-5">
              <p className="text-body-md text-body">
                No errands yet. Tap the mic above to speak one, or type it.
              </p>
            </div>
          ) : (
            <ul role="list" className="flex flex-col gap-6">
              {reminders.map((reminder) => (
                <li key={reminder.id}>
                  <ReminderCard
                    reminder={reminder}
                    currentMemberId={activeMember.id}
                    pending={pendingReminderId === reminder.id}
                    onAccept={(id) => void handleAccept(id, false)}
                    onDone={(id) => void handleDone(id, false)}
                    onDecline={(id) => void handleDecline(id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="this-phone-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="this-phone-heading" className="text-title-md text-ink">
              On this phone
            </h2>
            <p className="text-body-md text-body">
              Reminders for {activeMember.name} when they reach a family place.
            </p>
          </div>
          <EnableVoiceButton sarvamEnabled={sarvamEnabled} />
          <LocationTracker memberId={activeMember.id} onAlerts={handleTrackedAlerts} />
          <SimulateArrivalBar
            places={places}
            selectedPlaceId={selectedPlaceId}
            pending={simulating}
            onSelectPlace={setSelectedPlaceId}
            onSimulate={handleSimulateArrival}
          />
        </section>

        <section aria-labelledby="places-heading" className="rounded-xl border border-hairline bg-surface-card p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="places-heading" className="text-title-sm text-ink">
              Family places
            </h2>
            <Link
              href="/places"
              className="inline-flex min-h-tap items-center px-2 text-button text-primary hover:text-primary-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {places.length === 0 ? "Add a place" : "Add or change"}
            </Link>
          </div>
          {places.length === 0 ? (
            <p className="mt-2 text-body-md text-body">No places saved yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-hairline">
              {places.map((p) => (
                <li key={p.id} className="flex min-h-tap items-center justify-between gap-3 py-3">
                  <span className="text-title-md text-ink">{p.name}</span>
                  <span className="num text-body-md text-body">{formatRadius(p.radiusM)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      <AlertSheet
        alerts={alerts}
        reminders={reminders}
        currentMemberId={activeMember.id}
        conflictWinner={conflictWinner}
        feedback={alertFeedback}
        pending={pendingReminderId !== null}
        sarvamEnabled={sarvamEnabled}
        onVoiceReminder={handleVoiceReminder}
        onVoiceConflict={handleVoiceConflict}
        onAccept={(id) => void handleAccept(id, true)}
        onDone={(id) => void handleDone(id, true)}
        onDismiss={handleDismissAlerts}
      />
    </>
  );
}
