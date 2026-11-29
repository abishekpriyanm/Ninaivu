"use client";

import { useEffect, useRef, useState } from "react";
import { ApiClientError, createReminder, type MemberSummary, type PlaceItem, type ReminderItem } from "@/lib/api";

export type ErrandFormInitial = {
  task?: string;
  placeId?: string;
  assigneeId?: string | null;
};

type ErrandFormProps = {
  places: PlaceItem[];
  members: MemberSummary[];
  initial?: ErrandFormInitial;
  onClose: () => void;
  onCreated: (reminder: ReminderItem) => void;
  onError: (message: string) => void;
};

function formatRadius(m: number): string {
  return m >= 1000 ? `${(m / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })} km` : `${m} m`;
}

/** Typed errand form: task, Family place, and assignee (anyone or a member). */
export function ErrandForm({ places, members, initial, onClose, onCreated, onError }: ErrandFormProps) {
  const [task, setTask] = useState(() => initial?.task ?? "");
  const [placeId, setPlaceId] = useState(() => initial?.placeId || places[0]?.id || "");
  const [assigneeId, setAssigneeId] = useState<string>(() => initial?.assigneeId ?? "");
  const [taskTouched, setTaskTouched] = useState(false);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const taskInputRef = useRef<HTMLInputElement>(null);
  const placeSelectRef = useRef<HTMLSelectElement>(null);

  const effectivePlaceId = placeId || places[0]?.id || "";

  useEffect(() => {
    taskInputRef.current?.focus();
  }, []);

  const validateTask = (value: string): string | null => {
    if (value.trim().length === 0) {
      return "Please enter what needs doing.";
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    const nextTaskError = validateTask(task);
    const nextPlaceError = effectivePlaceId ? null : "Please choose a place.";
    setTaskTouched(true);
    setTaskError(nextTaskError);
    setPlaceError(nextPlaceError);

    if (nextTaskError) {
      taskInputRef.current?.focus();
      onError(nextTaskError);
      return;
    }
    if (nextPlaceError) {
      placeSelectRef.current?.focus();
      onError(nextPlaceError);
      return;
    }

    setSubmitting(true);
    try {
      const created = await createReminder({
        task: task.trim(),
        placeId: effectivePlaceId,
        assigneeId: assigneeId === "" ? null : assigneeId,
      });
      setTask("");
      setAssigneeId("");
      setTaskTouched(false);
      setTaskError(null);
      setPlaceError(null);
      onCreated(created);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : "Could not save reminder.";
      onError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const useRadioList = members.length <= 5;

  return (
    <section
      aria-labelledby="new-errand-heading"
      className="rounded-xl border border-hairline bg-surface-card p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="new-errand-heading" className="text-title-md text-ink">
          New errand
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="min-h-tap rounded-pill bg-surface-strong px-4 text-button text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Cancel
        </button>
      </div>

      <form onSubmit={handleSubmit} noValidate aria-labelledby="new-errand-heading" className="mt-4 flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <label htmlFor="errand-task" className="text-title-sm text-ink">
            What do you need?
          </label>
          <input
            ref={taskInputRef}
            id="errand-task"
            name="task"
            type="text"
            required
            maxLength={200}
            value={task}
            placeholder="e.g. Buy an egg tray"
            aria-invalid={taskError ? "true" : undefined}
            aria-describedby={taskError ? "errand-task-error" : undefined}
            onChange={(e) => {
              const val = e.target.value;
              setTask(val);
              if (taskError && val.trim().length > 0) {
                setTaskError(null);
              }
            }}
            onBlur={() => {
              if (taskTouched || task.length > 0) {
                setTaskError(validateTask(task));
              }
            }}
            className="min-h-tap w-full rounded-md border border-hairline bg-canvas px-4 py-3 text-body-md text-ink focus-visible:outline-2 focus-visible:outline-primary"
          />
          {taskError && (
            <p id="errand-task-error" className="text-body-sm text-semantic-down">
              {taskError}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="errand-place" className="text-title-sm text-ink">
            Place
          </label>
          <select
            ref={placeSelectRef}
            id="errand-place"
            name="placeId"
            required
            value={effectivePlaceId}
            aria-invalid={placeError ? "true" : undefined}
            aria-describedby={placeError ? "errand-place-error" : undefined}
            onChange={(e) => {
              setPlaceId(e.target.value);
              if (e.target.value) setPlaceError(null);
            }}
            className="min-h-tap w-full rounded-md border border-hairline bg-canvas px-4 py-3 text-body-md text-ink focus-visible:outline-2 focus-visible:outline-primary"
          >
            {places.length === 0 && <option value="">No places saved yet</option>}
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({formatRadius(p.radiusM)})
              </option>
            ))}
          </select>
          {placeError && (
            <p id="errand-place-error" className="text-body-sm text-semantic-down">
              {placeError}
            </p>
          )}
        </div>

        {useRadioList ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="text-title-sm text-ink">Who should get it?</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              <label
                htmlFor="assignee-anyone"
                className={`inline-flex min-h-tap cursor-pointer items-center gap-2 rounded-pill border px-4 text-body-md text-ink ${
                  assigneeId === "" ? "border-primary bg-surface-strong font-semibold" : "border-hairline bg-canvas"
                }`}
              >
                <input
                  id="assignee-anyone"
                  type="radio"
                  name="assigneeId"
                  value=""
                  checked={assigneeId === ""}
                  onChange={() => setAssigneeId("")}
                  className="h-4 w-4 accent-primary"
                />
                <span>Anyone</span>
              </label>

              {members.map((m) => (
                <label
                  key={m.id}
                  htmlFor={`assignee-${m.id}`}
                  className={`inline-flex min-h-tap cursor-pointer items-center gap-2 rounded-pill border px-4 text-body-md text-ink ${
                    assigneeId === m.id ? "border-primary bg-surface-strong font-semibold" : "border-hairline bg-canvas"
                  }`}
                >
                  <input
                    id={`assignee-${m.id}`}
                    type="radio"
                    name="assigneeId"
                    value={m.id}
                    checked={assigneeId === m.id}
                    onChange={() => setAssigneeId(m.id)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span>{m.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <div className="flex flex-col gap-2">
            <label htmlFor="errand-assignee" className="text-title-sm text-ink">
              Who should get it?
            </label>
            <select
              id="errand-assignee"
              name="assigneeId"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="min-h-tap w-full rounded-md border border-hairline bg-canvas px-4 py-3 text-body-md text-ink focus-visible:outline-2 focus-visible:outline-primary"
            >
              <option value="">Anyone in the family</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || places.length === 0}
          className="h-cta w-full rounded-pill bg-primary px-8 text-button text-on-primary hover:bg-primary-active active:bg-primary-active disabled:bg-primary-disabled focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {submitting ? "Saving…" : "Save errand"}
        </button>
      </form>
    </section>
  );
}
