/** "Sarvam key not set" banner: surface-strong, rounded-lg, body-sm. Shown when voice is unavailable. */
export function KeyBanner({ action }: { action?: React.ReactNode }) {
  return (
    <div role="status" className="flex items-start justify-between gap-3 rounded-lg bg-surface-strong px-4 py-3 text-body-sm text-ink">
      <p>
        <strong className="font-semibold">Sarvam key not set.</strong>{" "}
        <span className="text-body">Voice is off for now. You can still add errands by typing.</span>
      </p>
      {action}
    </div>
  );
}
