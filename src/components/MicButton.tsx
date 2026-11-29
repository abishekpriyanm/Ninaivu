"use client";

import Link from "next/link";

type MicButtonProps = {
  voiceOn: boolean;
  onOpenTypedForm?: () => void;
  recording?: boolean;
};

function MicGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-9 w-9 fill-none stroke-current" strokeWidth={2}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" strokeLinecap="round" />
      <path d="M12 18v3m-4 0h8" strokeLinecap="round" />
    </svg>
  );
}

/**
 * 88px primary circular CTA.
 * With Sarvam off, opens the typed errand form; with Sarvam on, links to /speak.
 */
export function MicButton({ voiceOn, onOpenTypedForm, recording = false }: MicButtonProps) {
  const baseClass =
    "relative inline-flex h-mic w-mic items-center justify-center rounded-full shadow-float transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary " +
    (recording
      ? "bg-primary-active text-on-primary ring-4 ring-primary-disabled"
      : "bg-primary text-on-primary hover:bg-primary-active active:bg-primary-active");

  return (
    <div className="flex flex-col items-center gap-2">
      {voiceOn ? (
        <Link href="/speak" aria-label="Speak a reminder" className={baseClass}>
          {recording && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full border-2 border-primary-disabled motion-safe:animate-ping motion-reduce:hidden"
            />
          )}
          <MicGlyph />
        </Link>
      ) : (
        <button type="button" onClick={onOpenTypedForm} aria-label="Add an errand" className={baseClass}>
          {recording && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full border-2 border-primary-disabled motion-safe:animate-ping motion-reduce:hidden"
            />
          )}
          <MicGlyph />
        </button>
      )}
      <span className="text-body-md font-semibold text-ink">
        {voiceOn ? "Tap to speak an errand" : "Tap to type an errand"}
      </span>
    </div>
  );
}
