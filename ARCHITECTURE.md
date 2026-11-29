# Ninaivu — Architecture

**Scope:** Round 2 prototype · Related: [PRD.md](PRD.md) · [TECH_STACK.md](TECH_STACK.md) · [NINAIVU_IMPLEMENTATION_PLAN.md](NINAIVU_IMPLEMENTATION_PLAN.md)

## 1. Overview

Ninaivu is a single Next.js application (UI + API routes) backed by Postgres. All calls to external services — Sarvam for voice and language, OpenStreetMap Nominatim for place search — go through the server. The browser records audio, plays audio, reads location and polls for updates; it never holds an API key.

```mermaid
flowchart LR
  subgraph Phone["Browser (Android Chrome / desktop)"]
    UI["Next.js UI<br/>mic · list · map · alerts"]
    MR["MediaRecorder<br/>(WebM/Opus)"]
    GEO["Geolocation<br/>watchPosition"]
    AUD["Audio playback"]
  end

  subgraph App["app container — Next.js server :3000"]
    API["API routes"]
    VOICE["voice module"]
    ERR["errands module"]
    PLACES["places module"]
    ARR["arrivals module"]
    AUTH["auth module"]
    SARVAM["sarvam client"]
    OSM["nominatim client<br/>(cache + 1 req/s)"]
  end

  DB[("db container<br/>Postgres 16")]
  S_STT["Sarvam speech-to-text<br/>saaras:v4"]
  S_LLM["Sarvam chat<br/>sarvam-105b"]
  S_TTS["Sarvam text-to-speech<br/>bulbul"]
  NOM["OpenStreetMap<br/>Nominatim"]
  TILES["OSM map tiles"]

  MR -- audio --> API
  GEO -- position --> API
  UI -- "poll every 3 s" --> API
  API --> VOICE & ERR & PLACES & ARR & AUTH
  VOICE --> SARVAM
  PLACES --> OSM
  SARVAM --> S_STT & S_LLM & S_TTS
  OSM --> NOM
  ERR & PLACES & ARR & AUTH --> DB
  API -- "base64 audio" --> AUD
  UI -. "Leaflet tiles" .-> TILES
```

## 2. Design principles

1. **The typed path is the spine; voice is a layer on top.** Every voice action ends in the same server call a typed form makes (create errand, apply reply). If Sarvam is missing or down, the product still works by typing.
2. **One shape for an errand.** Voice and typed input both produce an `ErrandDraft`, validated by one zod schema before anything is saved.
3. **Server owns the rules.** Radius checks, first-accept-wins, cooldowns and status changes happen in the server inside database transactions — never in the browser.
4. **Keyless by default.** The app starts with nothing configured except what `docker-compose.yml` provides. Missing `SARVAM_API_KEY` is a normal, handled state.
5. **No location history.** A position is used for one radius check and discarded.

## 3. Modules

Each module is a folder under `src/server/` with a small public interface; API routes stay thin.

| Module | Responsibility | Public interface (sketch) |
|---|---|---|
| `sarvam` | HTTP client for Sarvam. Reads key and model names from env. Throws `KeyNotSetError`. | `transcribe(audio, mime, langHint?)` · `chatJson(messages, schema)` · `speak(text, lang)` |
| `voice` | Turns audio into actions using `sarvam` + `errands`. Owns prompts and the confirm loop. | `draftFromAudio(familyId, memberId, audio)` · `confirmFromAudio(draftId, audio)` · `replyFromAudio(reminderId, memberId, audio)` · `reminderSpeech(reminderId, memberId)` |
| `errands` | Errand lifecycle and status rules. | `create(draft, by)` · `list(familyId)` · `accept(id, memberId)` · `complete(id, memberId)` · `decline` · `snooze` |
| `places` | Family places, place resolution, Nominatim search. | `search(familyId, query)` · `resolve(familyId, placeQuery)` · `save(familyId, place)` |
| `arrivals` | Radius check, dedupe, cooldown; returns alerts. | `check(memberId, lat, lng)` · `simulate(memberId, placeId)` |
| `auth` | Sessions, sign-up, login, demo login, invites. | `signUp` · `logIn` · `demoLogIn(memberId)` · `createFamily` · `inviteLink(familyId)` · `join(token)` · `currentMember(req)` |
| `geo` | Pure helpers. | `distanceMeters(a, b)` (haversine) · `inside(point, place)` |

## 4. Data model

```mermaid
erDiagram
  FAMILY ||--o{ MEMBER : has
  FAMILY ||--o{ PLACE : saves
  FAMILY ||--o{ REMINDER : owns
  PLACE ||--o{ REMINDER : "is where"
  MEMBER ||--o{ REMINDER : creates
  MEMBER ||--o{ ARRIVAL : triggers
  REMINDER ||--o{ ARRIVAL : "alerted by"

  FAMILY {
    string id PK
    string name
    string homeTown
    float homeLat
    float homeLng
    string inviteToken
    datetime createdAt
  }
  MEMBER {
    string id PK
    string familyId FK
    string name
    string email
    string passwordHash
    string language
    bool isDemo
  }
  PLACE {
    string id PK
    string familyId FK
    string name
    float lat
    float lng
    int radiusM
  }
  REMINDER {
    string id PK
    string familyId FK
    string createdById FK
    string placeId FK
    string assigneeId
    string task
    string taskOriginal
    string status
    string acceptedById
    string language
    datetime snoozedUntil
    datetime createdAt
    datetime updatedAt
  }
  ARRIVAL {
    string id PK
    string memberId FK
    string placeId FK
    string reminderId FK
    datetime createdAt
  }
```

`assigneeId = null` means "anyone in the family". `language` codes are BCP-47 (`ta-IN`, `hi-IN`, `en-IN`, …).

### Reminder states

```mermaid
stateDiagram-v2
  [*] --> OPEN : created (voice or typed)
  OPEN --> ACCEPTED : first member says "I'll get it"
  OPEN --> SNOOZED : "remind me later" (Could)
  SNOOZED --> OPEN : after 2 h
  ACCEPTED --> DONE : "bought it"
  ACCEPTED --> OPEN : accepter declines (Could)
  OPEN --> DONE : "bought it" without accepting first
  DONE --> [*]
```

**First accept wins:** `UPDATE reminder SET status='ACCEPTED', acceptedById=$me WHERE id=$id AND status='OPEN'`. If zero rows change, someone else already took it and the API returns `409 { acceptedBy }`.

## 5. Key flows

### 5.1 Speak an errand and confirm by voice

```mermaid
sequenceDiagram
  participant B as Browser (Amma)
  participant A as API
  participant S as Sarvam
  participant D as Postgres

  B->>A: POST /api/voice/draft (audio webm, ≤25 s)
  A->>S: speech-to-text (saaras:v4, language auto)
  S-->>A: transcript + language_code
  A->>S: chat (sarvam-105b, json_schema = ErrandDraft,<br/>family member names + Family places in prompt)
  S-->>A: ErrandDraft
  A->>D: resolve place (Family places → Nominatim near home town)
  A->>S: text-to-speech read-back in speaker's language
  A-->>B: { draftId, transcript, draft, place, audio }
  B->>B: play read-back, record answer
  B->>A: POST /api/voice/confirm (draftId, audio)
  A->>S: speech-to-text + chat (classify yes / no / change)
  alt yes
    A->>D: errands.create(draft)
    A-->>B: { reminder }
  else change
    A-->>B: updated draft + new read-back audio
  else unclear (2nd failure)
    A-->>B: { fallback: "form", draft }
  end
```

Drafts live in memory (or a short-lived table row) keyed by `draftId` for 10 minutes; nothing is saved to the family list until confirmed.

### 5.2 Arrival, spoken reminder, voice reply

```mermaid
sequenceDiagram
  participant B as Browser (Appa)
  participant A as API
  participant D as Postgres
  participant S as Sarvam
  participant O as Browser (Amma)

  alt real location (site open)
    B->>A: POST /api/position {lat,lng} (throttled)
  else demo
    B->>A: POST /api/arrivals/simulate {placeId}
  end
  A->>D: open reminders at places within radius,<br/>assigned to Appa or anyone,<br/>not alerted in last 4 h, < 2 today
  A->>D: insert ARRIVAL rows
  A-->>B: { alerts: [reminderId…] }
  B->>A: GET /api/voice/reminder/:id
  A->>S: chat (write reminder in Appa's language) + text-to-speech
  A-->>B: { text, audio }
  B->>B: show alert, play audio, record reply
  B->>A: POST /api/voice/reply/:id (audio)
  A->>S: speech-to-text + chat (intent: ACCEPT / DONE / LATER / DECLINE)
  A->>D: errands.accept / complete / snooze / decline
  A-->>B: { reminder }
  O->>A: GET /api/reminders (poll, 3 s)
  A-->>O: "Appa is getting it"
```

## 6. API surface

| Method & path | Purpose | Auth |
|---|---|---|
| `GET /api/health` | Liveness for Docker / Railway | none |
| `GET /api/config` | `{ sarvamEnabled, languages }` for the banner and language picker | none |
| `POST /api/auth/signup` · `/login` · `/logout` | Accounts | none / session |
| `POST /api/auth/demo` | Log in as a demo-family member | none |
| `POST /api/family` · `GET /api/family` | Create / read family | session |
| `POST /api/family/invite` · `POST /api/family/join` | Invite link, join by token | session |
| `GET /api/reminders` · `POST /api/reminders` | List (polled) / create from typed form | session |
| `POST /api/reminders/:id/{accept,done,decline,snooze}` | Status changes from buttons | session |
| `GET /api/places` · `POST /api/places` | Family places | session |
| `GET /api/places/search?q=` | Nominatim proxy, biased to home town | session |
| `POST /api/position` | Real location → alerts | session |
| `POST /api/arrivals/simulate` | Demo arrival → alerts | session |
| `POST /api/voice/draft` · `POST /api/voice/confirm` | Speak an errand, confirm it | session · Sarvam |
| `GET /api/voice/reminder/:id` · `POST /api/voice/reply/:id` | Spoken reminder, voice reply | session · Sarvam |

Voice routes return `503 { code: "SARVAM_KEY_NOT_SET" }` when no key is configured; the UI switches to the typed form and shows the banner.

## 7. Prompts and structured output

`chatJson` calls Sarvam chat completions with `response_format: { type: "json_schema", … }` so replies are schema-valid, then re-validates with zod. Three prompts, all in `src/server/voice/prompts.ts`:

| Prompt | Input | Output schema |
|---|---|---|
| **Extract errand** | transcript, language, member names, Family place names | `ErrandDraft { task, taskOriginal, placeQuery, assigneeName \| null, language, missing[] }` |
| **Classify answer** | transcript, current draft | `{ intent: YES \| NO \| CHANGE \| UNCLEAR, changes?: { radiusM?, assigneeName?, placeQuery?, task? } }` |
| **Reminder + reply** | reminder, recipient language / transcript of reply | `{ text }` · `{ intent: ACCEPT \| DONE \| LATER \| DECLINE \| UNCLEAR }` |

Rule in every prompt: never invent a task, place or person that wasn't said; return it in `missing` instead.

## 8. Client

- **Pages:** `/login`, `/` (family list + big mic + banner; with no session it opens the demo family, never a login wall, so the automated check sees the real main screen), `/speak` (recording; `?autostart=1` from the shortcut), `/places` (map + search + radius), `/family` (members + invite).
- **Recording:** `MediaRecorder` (WebM/Opus, accepted by Sarvam speech-to-text), auto-stop at 25 s or on silence/tap.
- **Audio:** Sarvam returns base64 WAV; played through one `<audio>` element unlocked by the "Enable voice reminders" tap.
- **Sync:** `GET /api/reminders` every 3 s while visible (paused when the tab is hidden).
- **Location:** `watchPosition` with high accuracy off; send at most every 30 s or after 100 m of movement.
- **PWA:** `manifest.webmanifest` with icons and a `shortcuts` entry → `/speak?autostart=1`.

## 9. Configuration and deployment

| Variable | Compose default | Live link (Railway) |
|---|---|---|
| `DATABASE_URL` | `postgresql://ninaivu:ninaivu@db:5432/ninaivu` | Railway Postgres URL |
| `SESSION_SECRET` | `dev-only-change-me` | random 32+ chars |
| `SARVAM_API_KEY` | empty → keyless mode | set |
| `SARVAM_STT_MODEL` / `SARVAM_LLM_MODEL` / `SARVAM_TTS_MODEL` / `SARVAM_TTS_SPEAKER` | `saaras:v4` / `sarvam-105b` / `bulbul:v3` / `shubh` | same, overridable |
| `NOMINATIM_USER_AGENT` | `Ninaivu-hackathon-prototype` | same + contact URL of the repo |

**Startup (both environments):** `prisma migrate deploy` → idempotent seed of the demo family → `next start` on port 3000. The `app` service waits for the `db` healthcheck.

**Compose rules (from the hackathon's build requirements):** defaults come from `environment:` with `${VAR:-default}` — no `env_file:`, because a missing `.env` must not stop startup. Only `app` publishes a port (`3000:3000`); `db` stays internal so it can't clash with a local Postgres. Nothing in compose needs a key.

```mermaid
flowchart LR
  subgraph Local["Judges' automated check"]
    C1["docker compose up"] --> APP1["app :3000"] --> DB1[("db")]
  end
  subgraph Live["Live link"]
    GH["GitHub repo"] --> RW["Railway app service<br/>(Dockerfile)"] --> PG[("Railway Postgres")]
    RW --> SV["Sarvam API"]
  end
```

## 10. Security and privacy

- Sarvam key only in server env; never sent to the browser or committed.
- Passwords hashed with bcrypt; sessions in an HTTP-only, signed cookie.
- Every query is scoped by the session member's `familyId`; invite tokens are random and can be rotated.
- No location history; audio is discarded after transcription; transcripts kept only on the reminder they created.
- Nominatim is called only from the server, cached, at most 1 request/second, with an identifying User-Agent and OSM attribution on the map.

## 11. Testing

Behaviour-level tests with Vitest against the module interfaces (no UI tests in Round 2):

- `geo`: inside/outside radius at the boundary.
- `errands`: first-accept-wins under two concurrent accepts; allowed state transitions.
- `arrivals`: 4 h cooldown and 2-per-day cap; "anyone" vs named assignee.
- `voice`: `ErrandDraft` validation rejects invented fields; `sarvam` stubbed so tests need no key.

Manual checks: clean-clone `docker compose up`; full Tamil and Hindi flow on the live link on Android Chrome.

## 12. Final product: AI reminder calls (not in Round 2)

Ships with the Android app (PRD §11). It adds one module and changes no existing rule.

- **`calls` module** (`src/server/calls`): `placeReminderCall(reminderId, memberId)` and `handleCallOutcome(callId, outcome)`. It is the only code that reads the telephony and voice-agent keys, the same way `sarvam` owns `SARVAM_API_KEY`. Without those keys, calls are off and the notification path runs.
- **Trigger.** `arrivals.check` already decides, in a transaction, whether a member should be alerted. When it returns "alert" and the member has calls on and it is calling hours, it calls `placeReminderCall` instead of only queueing the in-app/push alert.
- **The call.** Sarvam Voice Agents runs the conversation on a number from a telephony provider (Exotel, Twilio or Plivo). The agent gets the reminder text, member name and language, and one tool: `reply(intent)` with `ACCEPT | DONE | LATER | DECLINE`. The tool posts to `POST /api/calls/outcome` (signed webhook), which calls the same `errands` status functions as the buttons, so first-accept-wins and cooldowns hold.
- **Data.** `Member` gains `phoneE164`, `phoneVerifiedAt`, `callsEnabled`; `Family` gains `callHoursStart`, `callHoursEnd`. A `ReminderCall` row stores reminder, member, provider call ID, outcome and duration. No audio is stored.
- **Failure.** No answer, busy or webhook error → push notification; the arrival still counts towards the cooldown.
