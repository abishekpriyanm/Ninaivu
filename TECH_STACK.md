# Ninaivu — Tech stack

**Scope:** Round 2 prototype · Related: [PRD.md](PRD.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [NINAIVU_IMPLEMENTATION_PLAN.md](NINAIVU_IMPLEMENTATION_PLAN.md)

**Selection rules:** it must run from `docker compose up` with no keys, one codebase, few moving parts, and nothing that needs a paid account except Sarvam (and only for voice).

## At a glance

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript** | One language for UI and server; shared types for the errand shape |
| Runtime | **Node.js 22 LTS** | Stable, small Alpine/slim images |
| Web framework | **Next.js** (App Router, latest stable) | UI + API routes in one app and one container |
| UI | **React** + **Tailwind CSS** | Fast to build large, accessible, mobile-first screens |
| Map | **Leaflet** + **react-leaflet**, **OpenStreetMap tiles** | Free, no key; radius circle built in (`L.circle`) |
| Place search | **OpenStreetMap Nominatim** (server-side proxy) | Free, no key; viewbox bias to the family's home town |
| Database | **PostgreSQL 16** | Reliable, runs in compose, managed on Railway |
| ORM / migrations | **Prisma** | Typed queries, `prisma migrate deploy` on startup, seed script |
| Validation | **zod** | One schema for typed and voice errands; validates LLM output |
| Speech-to-text | **Sarvam** `saaras:v4` | Indian languages, auto language detection, code-mixed speech |
| Understanding | **Sarvam** chat `sarvam-105b` | JSON-schema structured output for the errand shape |
| Text-to-speech | **Sarvam** `bulbul:v3` (or `bulbul:v4-flash`) | Natural voices in 11 Indian languages |
| Auth | **bcryptjs** + **iron-session** (signed HTTP-only cookie) | No external auth service, works without keys |
| Tests | **Vitest** | Fast, TypeScript-native, behaviour tests on server modules |
| Container | **Docker** multi-stage build + **Docker Compose** | Required by the hackathon; one command to run |
| Live link | **Railway** (Dockerfile deploy + managed Postgres) | Deploys from GitHub in minutes, HTTPS by default |
| Browser APIs | `MediaRecorder`, `navigator.geolocation`, `<audio>`, Web App Manifest | Recording, location while open, playback, home-screen shortcut |

Pin exact versions in `package-lock.json` at project creation.

## Sarvam AI (voice and language)

Checked against docs.sarvam.ai on 29 Nov 2026. All three APIs use the header **`api-subscription-key: <key>`**.

### Speech-to-text
- `POST https://api.sarvam.ai/speech-to-text` (multipart/form-data)
- Fields: `file` (audio), `model`, `language_code` (`unknown` = auto-detect, or e.g. `ta-IN`).
- Model: **`saaras:v4`** (default and recommended; `saaras:v3` is legacy).
- Audio: WAV, MP3, AAC, OGG, OPUS, FLAC, MP4/M4A, **WebM** and more — the browser's `MediaRecorder` WebM/Opus output can be sent as-is.
- The REST API is meant for audio **under 30 seconds** → Ninaivu caps a recording at 25 s.
- Response: `transcript`, `language_code` (detected language), `language_probability`.
- Languages: 22 Indian languages + English (`hi-IN`, `ta-IN`, `bn-IN`, `te-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `gu-IN`, `pa-IN`, `od-IN`, `en-IN`, `as-IN`, `ur-IN`, and more).
- Docs: https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe

### Chat completions (understanding the errand)
- `POST https://api.sarvam.ai/v1/chat/completions` (OpenAI-style `messages`, `model`, `temperature`, `max_tokens`).
- Models: **`sarvam-105b`** (default for extraction) · `sarvam-105b-conversations` (lower latency, an option for intent classification).
- Structured output: `response_format: { type: "json_schema", json_schema: … }` — used for `ErrandDraft` and intent results, then re-checked with zod.
- Docs: https://docs.sarvam.ai/api-reference-docs/chat/chat-completions

### Text-to-speech
- `POST https://api.sarvam.ai/text-to-speech` (JSON)
- Fields: `text` (max 2,500 characters), `language_code`, `model`, `speaker`, optional `pace`, `output_audio_codec`.
- Models: **`bulbul:v3`** (API default; speakers such as `shubh`, `priya`, `kavya`, `rahul`) · `bulbul:v4-flash` (newest, 200+ language-specific personas).
- Languages (11): `bn-IN`, `en-IN`, `gu-IN`, `hi-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `od-IN`, `pa-IN`, `ta-IN`, `te-IN`. **A member's preferred language is chosen from these**, because reminders must be spoken back.
- Response: `audios[]` — base64 WAV by default (22,050 Hz).
- Docs: https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert

Model and speaker names are environment variables (`SARVAM_STT_MODEL`, `SARVAM_LLM_MODEL`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_SPEAKER`) so they can change without code edits.

## OpenStreetMap

- **Nominatim search** (`https://nominatim.openstreetmap.org/search?format=jsonv2&q=…&viewbox=…&countrycodes=in`): called only from the server, at most 1 request/second, results cached, identifying `User-Agent` — required by the public usage policy.
- **Tiles** (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`) with the "© OpenStreetMap contributors" attribution on the map. Fine for prototype traffic; a production launch would move to a tile provider.

## Project layout

```
ninaivu/
├─ docker-compose.yml        # app :3000 + db (postgres:16), working defaults
├─ Dockerfile                # multi-stage: deps → build → runtime (node:22-slim)
├─ .env.example              # DATABASE_URL, SESSION_SECRET, SARVAM_API_KEY, model names
├─ README.md
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/
│  └─ seed.ts                # demo family, idempotent
├─ public/
│  ├─ manifest.webmanifest   # icons + "Speak a reminder" shortcut
│  └─ icons/
└─ src/
   ├─ app/                   # pages: /, /login, /speak, /places, /family
   │  └─ api/                # thin route handlers
   ├─ components/            # MicButton, ReminderCard, AlertSheet, PlaceMap, KeyBanner…
   ├─ lib/                   # client helpers: recorder, audio player, polling, geolocation
   └─ server/
      ├─ sarvam/             # HTTP client, KeyNotSetError
      ├─ voice/              # prompts, draft/confirm/reply flows
      ├─ errands/            # lifecycle + status rules
      ├─ places/             # family places, Nominatim proxy + cache
      ├─ arrivals/           # radius check, cooldown, alerts
      ├─ auth/               # sessions, sign-up, demo login, invites
      └─ geo/                # haversine helpers
```

## Environment variables

| Variable | Required | Default in compose | Notes |
|---|---|---|---|
| `DATABASE_URL` | yes | `postgresql://ninaivu:ninaivu@db:5432/ninaivu` (fixed in compose, not read from `.env`) | Railway provides its own |
| `SESSION_SECRET` | yes | `dev-only-change-me` | Set a random value on the live link |
| `SARVAM_API_KEY` | no | *(empty)* | Empty → "Sarvam key not set" banner + typed flow |
| `SARVAM_STT_MODEL` | no | `saaras:v4` | |
| `SARVAM_LLM_MODEL` | no | `sarvam-105b` | |
| `SARVAM_TTS_MODEL` | no | `bulbul:v3` | |
| `SARVAM_TTS_SPEAKER` | no | `shubh` | Must exist for the chosen TTS model |
| `NOMINATIM_USER_AGENT` | no | `Ninaivu-hackathon-prototype` | Add the repo URL as contact |

## Deliberately not used (and why)

| Not used | Reason |
|---|---|
| Telephony / Sarvam Voice Agents | Needs keys and a phone number, and the Round 2 build must start keyless. Final product: AI reminder calls (PRD §11, ARCHITECTURE §12). |
| React Native / native Android | Can't be served on a port by `docker compose up`; second codebase. Launch plan. |
| Hosted Supabase / Firebase | Need keys to start → fails the no-keys rule. Local Postgres + own auth instead. |
| Google Maps / Places | Needs a key and billing. OpenStreetMap instead. |
| Firebase Cloud Messaging / web push | Keys and setup; in-app alerts are enough for the demo. |
| WebSockets / Supabase Realtime | 3-second polling is simpler and looks instant on camera. |
| PostGIS | A haversine distance check over a family's few places is enough. |
| Browser `SpeechRecognition` | Chrome-only, weak for code-mixed Indian speech; Sarvam chosen for all voice. |
| PostHog / analytics | Out of scope; privacy first for location data. |

## Local development

```bash
docker compose up --build
```

```bash
npm install && npx prisma migrate dev && npm run dev
```

```bash
npm test
```
