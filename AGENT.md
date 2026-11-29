# AGENT.md — Ninaivu

Ninaivu is a voice-first family errand reminder for the Build for Bharat hackathon (Round 2). A family member speaks an errand in their language; when any member reaches that place, Ninaivu speaks the reminder to them and they answer by voice.

**Deadline: 30 Nov 2026, 11:59 pm IST.** Every Must works before any Should starts.

## Read before you act

| Before you… | Read |
|---|---|
| start or resume work | [NINAIVU_IMPLEMENTATION_PLAN.md](NINAIVU_IMPLEMENTATION_PLAN.md): the build order and each step's **Done when** |
| decide what a feature should do, or its priority | [PRD.md](PRD.md): flow, requirement IDs, Must / Should / Could |
| add a module, route, table or prompt | [ARCHITECTURE.md](ARCHITECTURE.md): modules, API, data model, state machine, flows |
| add a dependency or call Sarvam / OpenStreetMap | [TECH_STACK.md](TECH_STACK.md): libraries, Sarvam endpoints and models, env vars |
| touch `docker-compose.yml`, `Dockerfile`, env vars, startup, auth, or `/` | [RULES_CHECKLIST.md](RULES_CHECKLIST.md): the hackathon rules the automated check enforces |
| build or change any UI | [DESIGN.md](DESIGN.md) for tokens, then **Design** below for how they apply here |

When a doc and the code disagree, the doc for that area wins; fix the code or update the doc in the same change.

## How to work

1. Take the first unfinished step in the implementation plan.
2. Build it as a vertical slice: data → server module → API route → UI.
3. Write behaviour tests for server rules (status changes, radius, cooldown, errand validation) with Sarvam stubbed.
4. The step is done only when its **Done when** line is observably true and `npm test` passes. Then commit with a message naming the step.
5. After any change to Docker, env vars or startup, rerun the clean start: no `.env`, `docker compose down -v && docker compose up --build`, open `http://localhost:3000`, see the home screen.

## Hard rules

These keep the submission alive. Each one maps to a line in RULES_CHECKLIST.md.

- **Keyless start.** `docker compose up` with no `.env` and no keys shows the real home screen. Compose sets defaults with `environment:` and `${VAR:-default}`; it has no `env_file:`.
- **One public port.** Only `app` publishes a port (`3000:3000`); `db` stays on the compose network.
- **`/` is the main screen.** A visitor with no session lands on the demo family's home screen. Login lives behind a header link.
- **Sarvam is optional and server-only.** Read `SARVAM_API_KEY` only in `src/server/sarvam`. Missing key → `KeyNotSetError` → `503 { code: "SARVAM_KEY_NOT_SET" }` → the UI shows the "Sarvam key not set" banner and the typed form.
- **The typed path is the spine.** Every voice action ends in the same server call a typed form makes.
- **Errands are never invented.** Anything the speaker didn't say goes into `missing`; the read-back asks for it.
- **Server owns the rules.** First-accept-wins, cooldowns and radius checks run in the server inside a transaction.
- **No location history.** A position is used for one radius check and discarded. Audio is discarded after transcription.
- **Our own code.** Start from a bare `create-next-app`; write the rest; commit in small steps.
- **Secrets stay out of git.** Real keys live in local `.env` (git-ignored) and Railway settings; `.env.example` holds placeholders only.

## Design

DESIGN.md is a design-system analysis of a marketing site. Use its **tokens and component shapes**; build Ninaivu's own identity on them.

**Identity**
- The product name and wordmark are **Ninaivu** / நினைவு. Use no other company's name, logo, wordmark or licensed fonts.
- Fonts: **Inter** (400 / 600 / 700) for all text, **JetBrains Mono** (500) for numbers: distances, radius, times. Load with `next/font`.
- Tokens become Tailwind theme values and CSS variables, named as in DESIGN.md (`primary`, `ink`, `body`, `hairline`, `surface-strong`, `rounded-xl`, …). Components use tokens only.

**Mapping to Ninaivu screens**

| Ninaivu element | DESIGN.md token / component |
|---|---|
| Top bar (wordmark, "I am" person switcher, Log in) | `top-nav-light`, 64px |
| Main navigation (Reminders, Speak, Places, Family) | Text links in the top bar from 640px up; below that a fixed 64px bottom tab bar with 24px icons and labels. Current page marked with `aria-current` |
| Mic button | circle, `rounded.full`, 88px, `primary`; recording = `primary-active` with a pulsing ring |
| Primary actions (Save, Accept, Enable voice reminders) | `button-pill-cta` (56px) |
| Secondary actions (Type instead, Simulate arrival) | `button-secondary-light` |
| Text links (Log in, Change) | `button-tertiary-text` |
| Reminder card | `product-ui-card-light`: white, 1px `hairline`, `rounded.xl`; padding 20px on mobile |
| Status chip | `badge-pill` with `ink` label text plus an 8px status dot: Open `muted`, Accepted `primary`, Done `semantic-up`, Declined / error `semantic-down` |
| Arrival alert (spoken reminder) | full-screen sheet on `surface-dark`, text `on-dark`, reminder text at `title-lg` (32px), Accept as `button-pill-cta` |
| "Sarvam key not set" banner | `surface-strong`, `rounded.lg`, `body-sm` text, `button-tertiary-text` action |
| Form fields | `text-input`; place search as `search-input-pill` |
| Map | Leaflet in a `rounded.xl` container with a `hairline` border; radius circle stroke `primary`, fill `primary` at 10% opacity |
| Transcript / read-back text | `body-md` in `ink`, shown in an `aria-live="polite"` region |

**Layout for a phone-first app**
- Single column, 16px side gutters, 24px between cards. The 96px section rhythm, display-mega heroes, asset rows, pricing and footers belong to marketing pages; Ninaivu screens use cards and lists.
- Elders are primary users: body text 16px minimum (18px for list items), every tap target 48px or larger, primary actions 56px.
- Every spoken message also appears as text on screen.
- Text people must read uses `ink`, `body`, `primary` or `semantic-down` (all ≥ 4.5:1 on white). `muted` (3.9:1) and `semantic-up` (2.8:1) are for dots, icons and decoration only.
- One shadow tier only (`0 4px 12px rgba(0,0,0,0.04)`), for the floating mic button and the alert sheet.
- Honour `prefers-reduced-motion`: replace the recording pulse with a static ring.

## Conventions

- TypeScript strict. Validate every API input and every LLM reply with zod.
- API route handlers stay thin; logic lives in `src/server/<module>` behind the interfaces in ARCHITECTURE.md §3.
- Language codes are BCP-47 (`ta-IN`, `hi-IN`, `en-IN`). A member's language comes from the 11 Sarvam text-to-speech languages.
- Sarvam model names and speaker come from env vars (`SARVAM_STT_MODEL`, `SARVAM_LLM_MODEL`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_SPEAKER`).
- OpenStreetMap search goes through `/api/places/search` only: cached, at most 1 request per second, identifying User-Agent, attribution on the map.
- Demo data (the seeded family) is created by an idempotent seed that runs on every start.
