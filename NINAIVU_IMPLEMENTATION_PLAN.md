# Ninaivu — Round 2 implementation plan

**Build for Bharat · Theme: Everyday access for all**
**Deadline:** 30 Nov 2026, 11:59 pm IST. Target: submitted by the evening of 30 Nov.

One build flow, worked top to bottom. Every step ends in something you can run and see.
Steps 1–4 make the whole product work with no voice and no keys. Steps 5–7 add Sarvam voice.
Steps 8–11 add the "Should" layer. Steps 12–15 ship it.
If time runs out, stop at the end of any step: everything before it still works.

---

## Product in one paragraph

A family member speaks an errand in their own language ("யாராவது புதுப்பேட்டை பக்கம் போனா ஒரு முட்டை ட்ரே வாங்கிட்டு வர சொல்லு"). Ninaivu turns it into a task, a place and who should do it, reads it back by voice, and saves it to the family's shared list once the speaker says yes. When any family member reaches that place, Ninaivu speaks the reminder to them in their language. They answer by voice, and the whole family sees who is getting it and when it is done.

## Decisions (from the grilling session)

| Area | Decision |
|---|---|
| Platform | Mobile-first website, runs with `docker compose up`. Works in Android Chrome. Native Android app = launch plan only. |
| Stack | Next.js (TypeScript, App Router) + Postgres + Prisma. Leaflet + OpenStreetMap tiles. Two compose services: `app`, `db`. |
| Languages | Member picks any Sarvam-supported language. Tamil, Hindi, English (incl. code-mixed) are tested and demoed. |
| Voice | Sarvam for speech-to-text, errand understanding (LLM) and text-to-speech. Called only from the server. |
| No key set | App starts and shows its main screen. Banner: "Sarvam key not set". Errands can still be added with a typed form. |
| Places | OpenStreetMap search (Nominatim), biased to the family's home town. Radius 250 m – 2 km, default 1 km. Saved as Family places. |
| Arrival | "Simulate arrival" button + real tracking while the site is open (browser geolocation). No background geofencing. |
| Who gets it | Whole family by default, or the named member. First to accept takes it; others see "Appa is getting it". |
| Reminder delivery | In-app alert + AI voice (Sarvam TTS). One "Enable voice reminders" tap unlocks audio. No push, no phone calls. |
| Login | Email + password in our own DB. Invites by link (shared on WhatsApp). Opening `/` with no session lands straight on the demo family's home screen (never a login wall), with "Log in / Sign up" in the header. |
| Backend services | No hosted Supabase/Firebase in Round 2: they need keys to start, which breaks the "starts without a `.env`" rule. Supabase goes in the launch plan. |
| Sync | Screens poll every 3 seconds. |
| Start shortcut | Web app manifest shortcut "🎙 Speak a reminder" opens straight into recording. Volume-button trigger = Android launch plan. |
| Live link | Railway (app + managed Postgres), `SARVAM_API_KEY` set only there. HTTPS (needed for mic and location). |

---

## Data model

```
Family      id, name, homeTown, homeLat, homeLng, inviteToken, createdAt
Member      id, familyId, name, email?, passwordHash?, language (e.g. "ta-IN"), isDemo, createdAt
Place       id, familyId, name, lat, lng, radiusM, createdAt
Reminder    id, familyId, createdById, task, taskOriginal, placeId, assigneeId? (null = anyone),
            status OPEN | ACCEPTED | DONE | DECLINED | SNOOZED,
            acceptedById?, transcript?, language, snoozedUntil?, createdAt, updatedAt
Arrival     id, memberId, placeId, reminderId, createdAt     -- dedupe + 4 h cooldown
```

No raw location history is stored: positions are checked against places and discarded.

### The errand contract (voice → app)

Every voice or typed errand becomes this shape, validated with zod (`src/server/errands/schema.ts`):

```ts
type ErrandDraft = {
  task: string;              // "buy an egg tray" (normalised, English)
  taskOriginal: string;      // the task in the speaker's own words / language
  placeQuery: string;        // "Pudupet"
  assigneeName: string|null; // "Appa", or null for anyone
  language: string;          // "ta-IN"
  missing: ("task"|"place")[]; // never invent a missing field
};
```

---

## Build flow

### 1. Skeleton that passes the automated check
- Next.js + TypeScript app, Prisma schema from above, Postgres service.
- `Dockerfile` (multi-stage) and `docker-compose.yml`:
  - `app` on port **3000:3000**, `db` = `postgres:16` with a named volume and a healthcheck.
  - Defaults baked into compose: `DATABASE_URL=postgresql://ninaivu:ninaivu@db:5432/ninaivu`, `SESSION_SECRET=dev-only-change-me`.
  - `SARVAM_API_KEY` passed through if present, empty otherwise: `SARVAM_API_KEY: ${SARVAM_API_KEY:-}`.
  - **No `env_file:` line** — compose fails when that file is missing. Use `environment:` with `${VAR:-default}` only.
  - **Don't publish the db port** (no `5432:5432`): it clashes with a Postgres already running on the judges' machine. Only `app` exposes a port.
  - `app` uses `depends_on: db: condition: service_healthy`.
  - Runtime image has OpenSSL installed and Prisma `binaryTargets` set for Linux, so the Prisma engine loads in the container.
  - On start: `prisma migrate deploy` then seed the demo family, then `next start`.
- Start from a bare `create-next-app`; everything else is our own code, committed in small steps from 29 Nov so the history shows it was written during the hackathon (rule: ~300+ own lines, not a template).
- `.env.example` with `DATABASE_URL`, `SESSION_SECRET`, `SARVAM_API_KEY` (placeholders).
- README: what it is, `docker compose up`, open `http://localhost:3000`, what needs a key.

**Done when:** fresh clone, no `.env`, `docker compose up` → `localhost:3000` shows the Ninaivu home screen (not a default page).

### 2. Demo family and the home screen
- Seed: family "Demo family" (home town Chennai), members Amma (ta-IN), Appa (ta-IN), Abishek (en-IN), Didi (hi-IN), place "Pudupet" (1 km).
- "Who am I?" switcher for the demo family (kept after login exists in step 10).
- `/` with no session opens the demo family's home screen directly — this is the "main screen" the automated check sees.
- Home screen: family reminder list (status chips), big mic button, "Sarvam key not set" banner when the key is missing.

**Done when:** a fresh browser opening `localhost:3000` sees the demo family's home screen with no login step; switching person changes the name on screen; the banner shows with no key.

### 3. Typed errand → shared list → arrival → accept (whole flow, no voice)
- Typed form: task, place (Family places dropdown), who (anyone / member).
- `POST /api/reminders`, list via `GET /api/reminders`, 3 s polling.
- "Simulate arrival" button: pick a place → `POST /api/arrivals/simulate` → server finds open reminders for that place and member → in-app alert card.
- Alert buttons: Accept / Done. **First accept wins:** `UPDATE … WHERE status='OPEN'`; others see "Appa is getting it".
- Arrival dedupe: one alert per reminder per member per 4 h, max 2 per day.

**Done when:** two browser tabs (Amma, Appa) — Amma adds an errand, Appa simulates arrival, sees the alert, accepts; Amma's tab shows "Appa is getting it" within 3 s, then Done.

### 4. Tests for the rules that must not break
Small, behaviour-level tests (Vitest):
- distance/radius check (inside / outside 1 km),
- first-accept-wins and status transitions,
- arrival cooldown and daily cap,
- `ErrandDraft` validation rejects invented or missing fields.

**Done when:** `npm test` passes.

### 5. Sarvam client (server only)
- Endpoints, models and language codes were checked on 29 Nov (see [TECH_STACK.md](TECH_STACK.md)): speech-to-text `saaras:v4`, chat `sarvam-105b` with JSON-schema output, text-to-speech `bulbul:v3`; header `api-subscription-key`. Model names live in env with defaults so they can change without code edits.
- One module (`src/server/sarvam`), three functions (ARCHITECTURE.md §3):
  - `transcribe(audio, langHint?) → { transcript, languageCode, languageProbability }`
  - `chatJson(messages, schema, options) → T` (JSON-schema output, re-validated with zod). The errand-extraction prompt that uses it lives in `src/server/voice/prompts.ts` (family member names and Family places in the prompt; never invent a place or task).
  - `speak(text, language) → { base64, mime }`
- No key → throws `KeyNotSetError`; API routes return `503 { code: "SARVAM_KEY_NOT_SET" }`; the UI shows the banner and the typed form.

**Done when:** with a key, a script turns a recorded Tamil clip into a valid `ErrandDraft`; without a key, the app still starts and the banner shows.

### 6. Speak an errand + voice confirmation
- Mic button → `MediaRecorder` → `POST /api/voice/draft` (audio) → transcript + `ErrandDraft`.
- Resolve the place: Family places by name first; otherwise OpenStreetMap search (step 8 — until then, Family places only).
- Read back in the speaker's language via `speak()`: "Pudupet, 1 km — anyone going there gets reminded to buy an egg tray. Shall I save it?"
- Speaker answers by voice → `POST /api/voice/confirm` → yes / no / change (e.g. "make it 2 km", "only Appa").
- Unclear or missing task/place → ask again by voice. After 2 failed tries → typed form, pre-filled.
- Show the live transcript and a recording indicator.

**Done when:** Amma speaks the Tamil egg-tray sentence, hears the read-back, says "ஆமாம்", and the reminder appears on Appa's tab.

### 7. Spoken reminder + voice reply
- On an arrival alert, the server writes the reminder in the recipient's language (LLM) and returns `speak()` audio.
- "Enable voice reminders" tap once per session (browser autoplay rule); then alerts play automatically.
- Reply by voice → transcribe → classify intent: ACCEPT / DONE / LATER / DECLINE → same status rules as step 3.

**Done when:** Appa simulates arrival, hears "நீங்க புதுப்பேட்டை பக்கத்துல இருக்கீங்க… வாங்கிட்டு வர முடியுமா?", says "சரி, வாங்கிட்டு வரேன்", and Amma sees "Appa is getting it". Same flow works with a Hindi member.

> **Checkpoint: the Must tier is done.** Commit, push, and keep this state deployable.

### 8. Places: search, map, radius
- Server-side proxy for Nominatim (`/api/places/search`): bias with a viewbox around the family's home town, set a proper User-Agent, max 1 request/second, cache results.
- Leaflet map with OSM tiles (with attribution), result pins, a radius circle, slider 250 m – 2 km.
- Save as a Family place; voice errands reuse Family places by name.
- Several matches from voice → read out the top options and ask which one.

**Done when:** searching "Pudupet" picks the Chennai one first; saving at 1.5 km shows the circle and the place is reused by the next spoken errand.

### 9. Real arrival tracking while the site is open
- `navigator.geolocation.watchPosition` while the app is open → throttle → `POST /api/position` → server radius check → same arrival path as step 3. Position is not stored.
- Clear permission prompt and a message if location is denied. "Simulate arrival" stays available.

**Done when:** on an Android phone with the site open, walking into a small test radius triggers the spoken reminder.

### 10. Login, family group, invites
- Sign up (name, email, password, language) with bcrypt; signed session cookie using `SESSION_SECRET`.
- Create family: name + home town (OpenStreetMap search sets home lat/lng).
- Invite link with a random token → "Share on WhatsApp" button (`https://wa.me/?text=…`) → join screen.
- Login page: **"Try the demo family"** button → signs into the seeded family, switcher kept. Login never blocks `/` for a visitor with no session.

**Done when:** a new user signs up, creates a family, a second user joins via the link, and both see the same reminders.

### 11. Start-recording shortcut
- Web app manifest with name, icons, `start_url`, and `shortcuts: [{ name: "Speak a reminder", url: "/speak?autostart=1" }]`.
- `/speak?autostart=1` opens straight into recording (mic permission already granted).

**Done when:** after "Add to Home screen" on Android, long-pressing the icon shows "Speak a reminder" and it starts recording.

> **Checkpoint: the Should tier is done.**

### 12. Clean-clone check
- On a different machine (or a fresh folder): `git clone` → `docker compose up` with no `.env` → main screen on port 3000.
- Check: repo is public, no real keys committed, `.env.example` complete, README accurate.

### 13. Live link on Railway
- Deploy from the GitHub repo; add a Railway Postgres; set `DATABASE_URL`, `SESSION_SECRET`, `SARVAM_API_KEY`.
- Test on Android Chrome over HTTPS: mic, location, voice read-back, spoken reminder.
- Keep it running through evaluation (results on 2 Dec).

### 14. Real-user test
- 3–5 people on the live link, unaided: at least one elder, at least one Hindi speaker.
- Record: how many finished, where they got stuck. Fix anything quick. Keep one short clip.

### 15. Video, deck, submit
- **Video (aim for 2:50, hard limit 3:00, YouTube public or unlisted — Vimeo/Drive are rejected):** problem (0:00–0:20) → full Tamil flow on two phones side by side, starting from the shortcut (0:20–1:55) → short Hindi flow (1:55–2:25) → user-test result and what's next (2:25–2:50).
- **Deck (PDF, ≤ 30 pages, ≤ 10 MB, text not images):** problem and solution · who it's for and how many (sourced market numbers) · what it depends on (Sarvam, OpenStreetMap, hosting) and what happens if they get costly or go down · launch plan (Tamil Nadu families via WhatsApp and residents' associations → Hindi-speaking states; native Android app with background geofencing, volume-button trigger, push and AI calls).
- Submit on the dashboard: repo, video, deck, live link. Watch for the verification email (~1 minute); fix and resubmit if it bounces back to draft.

---

## Could (only after step 13 works)
- "What do I need to buy nearby?" by voice.
- Snooze ("remind me later", 2 h) and "I can't buy it".
- Install prompt for the home screen.

## Out of scope for Round 2
Native Android app, background geofencing, volume-button trigger, push notifications, AI phone calls, SMS/email OTP, offline drafts, analytics.

## Risks to watch
- **Sarvam latency or limits during the demo** → record the video on the live link early; keep the typed form working.
- **Mic/location need HTTPS** → test on the live link, not a LAN IP.
- **Browser autoplay blocks audio** → the one-time "Enable voice reminders" tap.
- **OpenStreetMap search usage policy** → server proxy, cache, 1 req/s, real User-Agent.
- **Automated check fails** → step 12 before submitting; a failed check returns the submission to draft, so submit early enough to fix it.
