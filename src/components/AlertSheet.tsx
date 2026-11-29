"use client";

import { useEffect, useRef } from "react";
import type { ArrivalAlertItem, ReminderItem } from "@/lib/api";

type AlertSheetProps = {
  alerts: ArrivalAlertItem[];
  reminders: ReminderItem[];
  currentMemberId: string;
  conflictWinner: { reminderId: string; name: string } | null;
  feedback: string | null;
  pending?: boolean;
  onAccept: (reminderId: string) => void;
  onDone: (reminderId: string) => void;
  onDismiss: () => void;
};

/**
 * Full-screen dark arrival alert sheet built on native `<dialog>.showModal()`.
 * Shows reminder at title-lg (32px), Accept as button-pill-cta (56px), Done secondary,
 * and "<name> is getting it" when someone else won.
 */
export function AlertSheet({
  alerts,
  reminders,
  currentMemberId,
  conflictWinner,
  feedback,
  pending = false,
  onAccept,
  onDone,
  onDismiss,
}: AlertSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const currentAlert = alerts[0] ?? null;
  const isOpen = currentAlert !== null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const reminder = currentAlert ? reminders.find((r) => r.id === currentAlert.reminderId) ?? null : null;

  const winnerFromReminder =
    reminder?.status === "ACCEPTED" && reminder.acceptedBy && reminder.acceptedBy.id !== currentMemberId
      ? reminder.acceptedBy.name
      : null;

  const winnerFromConflict =
    currentAlert && conflictWinner?.reminderId === currentAlert.reminderId ? conflictWinner.name : null;

  const otherWinnerName = winnerFromConflict ?? winnerFromReminder;
  const acceptedByMe = reminder?.status === "ACCEPTED" && reminder.acceptedBy?.id === currentMemberId;
  const isDone = reminder?.status === "DONE";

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
        <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-between gap-6 px-4 py-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="rounded-pill bg-surface-dark-elevated px-4 py-2 text-body-sm font-semibold text-on-dark">
                {currentAlert.placeName}
              </span>
              {alerts.length > 1 && (
                <span className="num text-body-sm text-on-dark-soft">1 of {alerts.length}</span>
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
            <h1 id="alert-sheet-title" className="text-title-lg text-on-dark">
              {currentAlert.task}
            </h1>
            {reminder?.taskOriginal && reminder.taskOriginal !== currentAlert.task && (
              <p className="text-body-md text-on-dark-soft">{reminder.taskOriginal}</p>
            )}

            {otherWinnerName && (
              <div className="rounded-xl bg-surface-dark-elevated p-5">
                <p className="text-title-md text-on-dark">{otherWinnerName} is getting it</p>
              </div>
            )}

            {acceptedByMe && !otherWinnerName && (
              <div className="rounded-xl bg-surface-dark-elevated p-5">
                <p className="text-title-md text-on-dark">You&apos;re getting it</p>
              </div>
            )}

            {isDone && (
              <div className="rounded-xl bg-surface-dark-elevated p-5">
                <p className="text-title-md text-on-dark">Marked done</p>
              </div>
            )}

            <p aria-live="polite" className="min-h-6 text-body-md text-on-dark-soft">
              {feedback ?? ""}
            </p>
          </div>

          <div className="flex flex-col gap-3 pb-2">
            {!otherWinnerName && !acceptedByMe && !isDone && (
              <>
                <button
                  type="button"
                  autoFocus
                  disabled={pending}
                  onClick={() => onAccept(currentAlert.reminderId)}
                  className="h-cta w-full rounded-pill bg-primary px-8 text-button text-on-primary hover:bg-primary-active active:bg-primary-active disabled:bg-primary-disabled focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark"
                >
                  {pending ? "Saving…" : "Accept"}
                </button>
                <button
                  type="button"
                  disabled={pending}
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
                  disabled={pending}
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
                  disabled={pending}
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
      )}
    </dialog>
  );
}
