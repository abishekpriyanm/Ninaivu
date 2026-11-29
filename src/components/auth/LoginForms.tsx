"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { DEFAULT_LANGUAGE, TTS_LANGUAGES, type LanguageCode } from "@/lib/languages";
import { demoLogIn, errorMessage, logIn, safeNext, signUp } from "./client";
import { card, ctaButton, errorText, fieldLabel, textInput } from "./styles";

type Tab = "login" | "signup";

/** /login: Log in / Sign up tabs, and the "Try the demo family" shortcut. `?next=/path` returns there after. */
export function LoginForms({ demoMemberId }: { demoMemberId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [tab, setTab] = useState<Tab>(params.get("tab") === "signup" ? "signup" : "login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = useId();

  const finish = () => {
    router.push(next);
    router.refresh();
  };

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      finish();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const selectTab = (t: Tab) => {
    setTab(t);
    setError(null);
  };

  const tabClass = (t: Tab) =>
    `min-h-tap flex-1 rounded-pill px-4 text-button focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
      tab === t ? "bg-canvas text-ink shadow-float" : "text-body hover:text-ink"
    }`;

  return (
    <div className="flex flex-col gap-6">
      <section className={card} aria-labelledby={`${ids}-demo`}>
        <h2 id={`${ids}-demo`} className="text-title-md text-ink">
          Just looking?
        </h2>
        <p className="mt-1 text-body-md text-body">See Ninaivu with a ready-made family. No account needed.</p>
        <button
          type="button"
          className={`${ctaButton} mt-4`}
          disabled={busy}
          onClick={() => run(() => demoLogIn(demoMemberId))}
        >
          Try the demo family
        </button>
      </section>

      <section className={card} aria-label="Your account">
        <div role="tablist" aria-label="Log in or sign up" className="flex gap-1 rounded-pill bg-surface-strong p-1">
          <button
            type="button"
            role="tab"
            id={`${ids}-tab-login`}
            aria-selected={tab === "login"}
            aria-controls={`${ids}-panel`}
            className={tabClass("login")}
            onClick={() => selectTab("login")}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            id={`${ids}-tab-signup`}
            aria-selected={tab === "signup"}
            aria-controls={`${ids}-panel`}
            className={tabClass("signup")}
            onClick={() => selectTab("signup")}
          >
            Sign up
          </button>
        </div>

        <div id={`${ids}-panel`} role="tabpanel" aria-labelledby={`${ids}-tab-${tab}`} className="mt-5">
          {tab === "login" ? (
            <LogInForm busy={busy} onSubmit={(email, password) => run(() => logIn(email, password))} />
          ) : (
            <SignUpForm busy={busy} onSubmit={(p) => run(() => signUp(p))} />
          )}
          <p aria-live="polite" className={`${errorText} mt-3 min-h-6`}>
            {error}
          </p>
        </div>
      </section>
    </div>
  );
}

function LogInForm({ busy, onSubmit }: { busy: boolean; onSubmit: (email: string, password: string) => void }) {
  const id = useId();
  const handle = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    onSubmit(String(form.get("email") ?? ""), String(form.get("password") ?? ""));
  };
  return (
    <form onSubmit={handle} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-email`} className={fieldLabel}>
          Email
        </label>
        <input id={`${id}-email`} name="email" type="email" autoComplete="email" required className={textInput} />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-password`} className={fieldLabel}>
          Password
        </label>
        <input
          id={`${id}-password`}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={textInput}
        />
      </div>
      <button type="submit" disabled={busy} className={ctaButton}>
        {busy ? "Logging in…" : "Log in"}
      </button>
    </form>
  );
}

function SignUpForm({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (p: { name: string; email: string; password: string; language: LanguageCode }) => void;
}) {
  const id = useId();
  const [language, setLanguage] = useState<LanguageCode>(DEFAULT_LANGUAGE);
  const handle = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    onSubmit({
      name: String(form.get("name") ?? ""),
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      language,
    });
  };
  return (
    <form onSubmit={handle} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-name`} className={fieldLabel}>
          Your name
        </label>
        <input id={`${id}-name`} name="name" autoComplete="name" required maxLength={100} className={textInput} />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-email`} className={fieldLabel}>
          Email
        </label>
        <input id={`${id}-email`} name="email" type="email" autoComplete="email" required className={textInput} />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-password`} className={fieldLabel}>
          Password
        </label>
        <input
          id={`${id}-password`}
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          aria-describedby={`${id}-password-hint`}
          className={textInput}
        />
        <p id={`${id}-password-hint`} className="text-body-sm text-body">
          At least 8 characters.
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-language`} className={fieldLabel}>
          Language Ninaivu speaks to you in
        </label>
        <select
          id={`${id}-language`}
          name="language"
          value={language}
          onChange={(e) => setLanguage(e.target.value as LanguageCode)}
          className={textInput}
        >
          {TTS_LANGUAGES.map((l) => (
            <option key={l.code} value={l.code} lang={l.code}>
              {l.nativeName === l.name ? l.name : `${l.nativeName} · ${l.name}`}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" disabled={busy} className={ctaButton}>
        {busy ? "Creating account…" : "Sign up"}
      </button>
    </form>
  );
}
