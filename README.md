# Ninaivu · நினைவு

A voice-first family errand reminder, built for the Build for Bharat hackathon (Round 2).

A family member speaks an errand in their own language: "யாராவது புதுப்பேட்டை பக்கம் போனா ஒரு முட்டை ட்ரே வாங்கிட்டு வர சொல்லு" ("if anyone goes near Pudupet, ask them to bring an egg tray"). Ninaivu works out the task, the place and who should do it, reads it back, and adds it to the family's shared list. When any family member reaches that place, Ninaivu speaks the reminder to them in their language, they answer by voice, and the whole family sees who is getting it.

## Run it

```bash
docker compose up --build
```

Then open **http://localhost:3000**. You land on the demo family's home screen (Amma, Appa, Abishek, Didi). No login is needed.

No `.env` file and no keys are required. `docker-compose.yml` sets working defaults for every variable. The only published port is `3000`; Postgres stays inside the compose network.

To start fresh: `docker compose down -v && docker compose up --build`.

## What needs a key

| Feature | Needs |
|---|---|
| Home screen, family list, typed errands, simulate arrival, places, map | nothing |
| Speaking an errand, spoken read-back, spoken reminders, voice replies | `SARVAM_API_KEY` ([Sarvam AI](https://www.sarvam.ai/)) |

Without a key the app shows a **"Sarvam key not set"** banner and you add errands by typing. To turn voice on:

```bash
SARVAM_API_KEY=your-key docker compose up --build
```

or put `SARVAM_API_KEY=…` in a local `.env` (git-ignored): Compose reads it for the `${VAR}` defaults. The app always talks to the compose `db`, whatever `DATABASE_URL` your `.env` holds.

Every variable is listed in [`.env.example`](.env.example).

## Local development

Requires Node.js 22+ and a Postgres 16 you can reach. A throwaway one:

```bash
docker run -d --name ninaivu-dev-pg -p 5432:5432 \
  -e POSTGRES_USER=ninaivu -e POSTGRES_PASSWORD=ninaivu -e POSTGRES_DB=ninaivu postgres:16
```

```bash
cp .env.example .env          # DATABASE_URL already points at localhost:5432; add SARVAM_API_KEY for voice
npm install
npx prisma migrate dev        # create tables
npm run db:seed               # demo family (safe to re-run)
npm run dev                   # http://localhost:3000
```

Stop `npm run dev` before `docker compose up`: both use port 3000.

## Tests

```bash
npm test
```

Behaviour tests for the server rules (Vitest), with Sarvam stubbed: no key needed. Tests that need Postgres (first-accept-wins, cooldowns, voice flows, accounts) skip unless `DATABASE_URL` is set:

```bash
DATABASE_URL=postgresql://ninaivu:ninaivu@localhost:5432/ninaivu npm test
```

Live Sarvam check (uses `SARVAM_API_KEY` from `.env`):

```bash
npx tsx scripts/sarvam-smoke.ts --tts "யாராவது புதுப்பேட்டை பக்கம் போனா ஒரு முட்டை ட்ரே வாங்கிட்டு வர சொல்லு" ta-IN /tmp/egg.wav
npx tsx scripts/sarvam-smoke.ts /tmp/egg.wav     # → transcript + ErrandDraft (egg tray · Pudupet · anyone · ta-IN)
```

### Try the whole flow by hand

1. Open http://localhost:3000 in two windows (one normal, one incognito). Pick **Amma** in one and **Appa** in the other with the person switcher.
2. Amma: tap the mic and say the errand (or **Type instead**: "buy an egg tray", Pudupet, Anyone). With a key you hear it read back; say "ஆமாம்" / "yes".
3. Appa: tap **Enable voice reminders**, then **Simulate arrival** → Pudupet. The alert speaks the reminder; say "சரி, வாங்கிட்டு வரேன்" or tap **Accept**.
4. Amma's list shows "Appa is getting it" within 3 seconds. Appa says "வாங்கிட்டேன்" or taps **Done**.

Mic and location need `localhost` or HTTPS.

## How it's built

Next.js (App Router, TypeScript) · Postgres + Prisma · Tailwind · Leaflet + OpenStreetMap · Sarvam AI for speech-to-text, understanding and text-to-speech (server-side only).

- [PRD.md](PRD.md): what it does and why
- [ARCHITECTURE.md](ARCHITECTURE.md): modules, API, data model
- [TECH_STACK.md](TECH_STACK.md): libraries and Sarvam endpoints
- [NINAIVU_IMPLEMENTATION_PLAN.md](NINAIVU_IMPLEMENTATION_PLAN.md): build order

Map data © OpenStreetMap contributors.
