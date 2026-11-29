"use client";

import type { ReminderItem, ReminderStatusValue } from "@/lib/api";

type ReminderCardProps = {
  reminder: ReminderItem;
  currentMemberId: string;
  pending?: boolean;
  onAccept: (id: string) => void;
  onDone: (id: string) => void;
  onDecline: (id: string) => void;
};

const STATUS_CHIP: Record<ReminderStatusValue, { label: string; dotClass: string }> = {
  OPEN: { label: "Open", dotClass: "bg-muted" },
  ACCEPTED: { label: "Accepted", dotClass: "bg-primary" },
  DONE: { label: "Done", dotClass: "bg-semantic-up" },
  DECLINED: { label: "Declined", dotClass: "bg-semantic-down" },
  SNOOZED: { label: "Snoozed", dotClass: "bg-accent-yellow" },
};

/** One family reminder card with status chip, "<name> is getting it", and >=48px actions. */
export function ReminderCard({
  reminder,
  currentMemberId,
  pending = false,
  onAccept,
  onDone,
  onDecline,
}: ReminderCardProps) {
  const chip = STATUS_CHIP[reminder.status];
  const isOpenLike = reminder.status === "OPEN" || reminder.status === "SNOOZED";
  const isAccepted = reminder.status === "ACCEPTED";
  const acceptedByMe = isAccepted && reminder.acceptedBy?.id === currentMemberId;

  return (
    <article className="flex flex-col gap-4 rounded-xl border border-hairline bg-surface-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h3 className="text-title-md text-ink">{reminder.task}</h3>
          {reminder.taskOriginal && reminder.taskOriginal !== reminder.task && (
            <p className="text-body-md text-body">{reminder.taskOriginal}</p>
          )}
        </div>
        <span className="inline-flex shrink-0 items-center gap-2 rounded-pill bg-surface-strong px-3 py-1 text-caption-strong text-ink">
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${chip.dotClass}`} />
          <span>{chip.label}</span>
        </span>
      </div>

      <p className="text-body-md text-body">
        <span className="font-semibold text-ink">{reminder.place.name}</span>
        {" · "}
        <span>{reminder.assignee ? `For ${reminder.assignee.name}` : "Anyone"}</span>
        {" · "}
        <span>By {reminder.createdBy.name}</span>
      </p>

      {isAccepted && reminder.acceptedBy && (
        <p className="text-body-strong text-primary">{reminder.acceptedBy.name} is getting it</p>
      )}

      {reminder.status === "DONE" && reminder.acceptedBy && (
        <p className="text-body-md text-body">Got by {reminder.acceptedBy.name}</p>
      )}

      {(isOpenLike || isAccepted) && (
        <div className="flex flex-wrap gap-3">
          {isOpenLike && (
            <>
              <button
                type="button"
                disabled={pending}
                onClick={() => onAccept(reminder.id)}
                aria-label={`Accept ${reminder.task}`}
                className="min-h-tap rounded-pill bg-primary px-5 text-button text-on-primary hover:bg-primary-active active:bg-primary-active disabled:bg-primary-disabled focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Accept
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => onDone(reminder.id)}
                aria-label={`Done ${reminder.task}`}
                className="min-h-tap rounded-pill bg-surface-strong px-5 text-button text-ink disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Done
              </button>
            </>
          )}

          {isAccepted && (
            <>
              <button
                type="button"
                disabled={pending}
                onClick={() => onDone(reminder.id)}
                aria-label={`Done ${reminder.task}`}
                className="min-h-tap rounded-pill bg-primary px-5 text-button text-on-primary hover:bg-primary-active active:bg-primary-active disabled:bg-primary-disabled focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Done
              </button>
              {acceptedByMe && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => onDecline(reminder.id)}
                  aria-label={`Can't get it ${reminder.task}`}
                  className="min-h-tap rounded-pill bg-surface-strong px-5 text-button text-ink disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Can&apos;t get it
                </button>
              )}
            </>
          )}
        </div>
      )}
    </article>
  );
}
