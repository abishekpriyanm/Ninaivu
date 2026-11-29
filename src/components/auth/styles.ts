/** Token-based class strings shared by the login, family and join screens (AGENT.md Design). */

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/** button-pill-cta, 56px */
export const ctaButton = `inline-flex h-cta w-full items-center justify-center rounded-pill bg-primary px-8 text-button text-on-primary hover:bg-primary-active active:bg-primary-active disabled:bg-primary-disabled ${focus}`;

/** button-secondary-light */
export const secondaryButton = `inline-flex min-h-tap w-full items-center justify-center rounded-pill bg-surface-strong px-6 text-button text-ink hover:bg-hairline disabled:opacity-60 ${focus}`;

/** button-tertiary-text */
export const textButton = `inline-flex min-h-tap items-center px-2 text-button text-primary hover:text-primary-active ${focus}`;

/** text-input */
export const textInput =
  "min-h-tap w-full rounded-md border border-hairline bg-canvas px-4 py-3 text-body-md text-ink focus-visible:outline-2 focus-visible:outline-primary";

/** search-input-pill */
export const searchInput =
  "min-h-tap w-full rounded-pill border border-hairline bg-surface-soft px-5 py-3 text-body-md text-ink focus-visible:outline-2 focus-visible:outline-primary";

export const fieldLabel = "text-title-sm text-ink";

/** product-ui-card-light */
export const card = "rounded-xl border border-hairline bg-surface-card p-5";

export const errorText = "text-body-sm text-semantic-down";
