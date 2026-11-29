"use client";

import { useEffect, useRef } from "react";
import type { ArrivalAlertItem, ReminderItem } from "@/lib/api";
import { useAudioUnlocked } from "./voice/EnableVoiceButton";
import { AnswerByVoiceButton, useAlertVoice } from "./voice/AlertVoice";

type AlertSheetProps = {
  alerts: ArrivalAlertItem[];
  reminders: ReminderItem[];
  currentMemberId: string;
  conflictWinner: { reminderId: string; name: string } | null;
  feedback: string | null;
  pending?: boolean;
  /** Sarvam key set on the server; voice also needs the browser audio unlock. */
  sarvamEnabled?: boolean;
  onAccept: (reminderId: string) => void;
  onDone: (reminderId: string) => void;
  onDismiss: () => void;
  /** A voice reply changed the reminder (same server calls as the buttons). */
  onVoiceReminder?: (reminder: ReminderItem) => void;
  /** A voice ACCEPT lost the race: someone else is getting it. */
  onVoiceConflict?: (reminderId: string, winnerName: string) => void;
};

const noop = () => {};

/**
 * Full-screen dark arrival alert sheet built on native `<dialog>.showModal()`.
 * Shows reminder at title-lg (32px), Accept as button-pill-cta (56px), Done secondary,
 * and "<name> is getting it" when someone else won.
 * With voice on (Sarvam key + audio unlocked) it also speaks the reminder in the recipient's
 * language and offers "Answer by voice"; any voice failure falls back to text and buttons.
 */
export function AlertSheet({
  alerts,
  reminders,
  currentMemberId,
  conflictWinner,
  feedback,
  pending = false,
  sarvamEnabled = false,
  onAccept,
  onDone,
  onDismiss,
  onVoiceReminder = noop,
  onVoiceConflict = noop,
}: AlertSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const currentAlert = alerts[0] ?? null;
  const isOpen = currentAlert !== null;
  const audioUnlocked = useAudioUnlocked();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="alert-sheet-title"
      onClose={(e) => {
        e.currentTarget.returnValue = "";
        if (isOpen) onDismiss();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none border-0 bg-surface-dark p-0 text-on-dark shadow-float [overscroll-behavior:contain] backdrop:overflow-hidden backdrop:bg-surface-dark backdrop:[overscroll-behavior:contain]"
    >
      {currentAlert && (
        <AlertContent
          key={currentAlert.reminderId}
          alert={currentAlert}
          alertCount={alerts.length}
          reminder={reminders.find((r) => r.id === currentAlert.reminderId) ?? null}
          currentMemberId={currentMemberId}
          conflictWinner={conflictWinner}
          feedback={feedback}
          pending={pending}
          voiceEnabled={sarvamEnabled && audioUnlocked}
          onAccept={onAccept}
          onDone={onDone}
          onDismiss={onDismiss}
          onVoiceReminder={onVoiceReminder}
          onVoiceConflict={onVoiceConflict}
        />
      )}
    </dialog>
  );
}

type AlertContentProps = {
  alert: ArrivalAlertItem;
  alertCount: number;
  reminder: ReminderItem | null;
  currentMemberId: string;
  conflictWinner: { reminderId: string; name: string } | null;
  feedback: string | null;
  pending: boolean;
  voiceEnabled: boolean;
  onAccept: (reminderId: string) => void;
  onDone: (reminderId: string) => void;
  onDismiss: () => void;
  onVoiceReminder: (reminder: ReminderItem) => void;
  onVoiceConflict: (reminderId: string, winnerName: string) => void;
};

function AlertContent({
  alert: currentAlert,
  alertCount,
  reminder,
  currentMemberId,
  conflictWinner,
  feedback,
  pending,
  voiceEnabled,
  onAccept,
  onDone,
  onDismiss,
  onVoiceReminder,
  onVoiceConflict,
}: AlertContentProps) {
  const voice = useAlertVoice({
    reminderId: currentAlert.reminderId,
    enabled: voiceEnabled,
    onReminder: onVoiceReminder,
    onConflict: onVoiceConflict,
  });
  const spokenText = voice.active ? voice.spokenText : null;
  const busy = pending || voice.phase === "recording" || voice.phase === "sending";

  const winnerFromReminder =
    reminder?.status === "ACCEPTED" && reminder.acceptedBy && reminder.acceptedBy.id !== currentMemberId
      ? reminder.acceptedBy.name
      : null;

  const winnerFromConflict =
    conflictWinner?.reminderId === currentAlert.reminderId ? conflictWinner.name : null;

  const otherWinnerName = winnerFromConflict ?? winnerFromReminder;
  const acceptedByMe = reminder?.status === "ACCEPTED" && reminder.acceptedBy?.id === currentMemberId;
  const isDone = reminder?.status === "DONE";

  // The status boxes already say these; show the voice outcome only when it adds something.
  const statusLines = [
    otherWinnerName ? `${otherWinnerName} is getting it` : null,
    acceptedByMe ? "You're getting it" : null,
    isDone ? "Marked done" : null,
  ];
  const voiceOutcome = voice.outcome && !statusLines.includes(voice.outcome) ? voice.outcome : null;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-between gap-6 px-4 py-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="rounded-pill bg-surface-dark-elevated px-4 py-2 text-body-sm font-semibold text-on-dark">
            {currentAlert.placeName}
          </span>
          {alertCount > 1 && (
            <span className="num text-body-sm text-on-dark-soft">1 of {alertCount}</span>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="min-h-tap rounded-pill bg-surface-dark-elevated px-5 text-button text-on-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark"
        >
          Close
        </button>
      </div>

      <div className="flex flex-col gap-4">
        <p className="text-body-md text-on-dark-soft">
          You&apos;re near {currentAlert.placeName}
        </p>
        {spokenText ? (
          <>
            {/* What Ninaivu just said, in the recipient's language (every spoken message is also on screen). */}
            <h1 id="alert-sheet-title" className="text-title-lg text-on-dark">
              {spokenText}
            </h1>
            <p className="text-body-md text-on-dark-soft">{currentAlert.task}</p>
          </>
        ) : (
          <>
            <h1 id="alert-sheet-title" className="text-title-lg text-on-dark">
              {currentAlert.task}
            </h1>
            {reminder?.taskOriginal && reminder.taskOriginal !== currentAlert.task && (
              <p className="text-body-md text-on-dark-soft">{reminder.taskOriginal}</p>
            )}
          </>
        )}

        {/* One live region: status boxes, what the recipient said, and the voice outcome. */}
        <div aria-live="polite" className="flex min-h-6 flex-col gap-4">
          {voice.transcript && (
            <p className="text-body-md text-on-dark-soft">
              You said: <span className="text-on-dark">&ldquo;{voice.transcript}&rdquo;</span>
            </p>
          )}

          {otherWinnerName && (
            <div className="rounded-xl bg-surface-dark-elevated p-5">
              <p className="text-title-md text-on-dark">{otherWinnerName} is getting it</p>
            </div>
          )}

          {acceptedByMe && !otherWinnerName && !isDone && (
            <div className="rounded-xl bg-surface-dark-elevated p-5">
              <p className="text-title-md text-on-dark">You&apos;re getting it</p>
            </div>
          )}

          {isDone && (
            <div className="rounded-xl bg-surface-dark-elevated p-5">
              <p className="text-title-md text-on-dark">Marked done</p>
            </div>
          )}

          {voiceOutcome && <p className="text-title-md text-on-dark">{voiceOutcome}</p>}
          {feedback && <p className="text-body-md text-on-dark-soft">{feedback}</p>}
        </div>
      </div>

      <div className="flex flex-col gap-3 pb-2">
        {!isDone && <AnswerByVoiceButton voice={voice} />}
        {!otherWinnerName && !acceptedByMe && !isDone && (
          <>
            <button
              type="button"
              autoFocus
              disabled={busy}
              onClick={() => onAccept(currentAlert.reminderId)}
              className="h-cta w-full rounded-pill bg-primary px-8 text-button text-on-primary hover:bg-primary-active active:bg-primary-active disabled:bg-primary-disabled focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark"
            >
              {pending ? "Saving…" : "Accept"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDone(currentAlert.reminderId)}
              className="min-h-tap w-full rounded-pill bg-surface-dark-elevated px-6 text-button text-on-dark disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark"
            >
              Done
            </button>
          </>
        )}

        {acceptedByMe && !isDone && (
          <>
            <button
              type="button"
              autoFocus
              disabled={busy}
              onClick={() => onDone(currentAlert.reminderId)}
              className="h-cta w-full rounded-pill bg-primary px-8 text-button text-on-primary hover:bg-primary-active active:bg-primary-active disabled:bg-primary-disabled focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark"
            >
              Done
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-tap w-full rounded-pill bg-surface-dark-elevated px-6 text-button text-on-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark"
            >
              Close
            </button>
          </>
        )}

        {otherWinnerName && !isDone && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDone(currentAlert.reminderId)}
              className="min-h-tap w-full rounded-pill bg-surface-dark-elevated px-6 text-button text-on-dark disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark"
            >
              Done
            </button>
            <button
              type="button"
              autoFocus
              onClick={onDismiss}
              className="h-cta w-full rounded-pill border border-on-dark-soft bg-transparent px-8 text-button text-on-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark"
            >
              Close
            </button>
          </>
        )}

        {isDone && (
          <button
            type="button"
            autoFocus
            onClick={onDismiss}
            className="h-cta w-full rounded-pill bg-surface-dark-elevated px-8 text-button text-on-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark"
          >
            Close
          </button>
        )}
      </div>
    </div>
  );
}
