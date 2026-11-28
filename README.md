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

Every variable is listed in [`.env.example`](.env.example).

## Local development

Requires Node.js 22+ and a Postgres 16 you can reach.

```bash
cp .env.example .env          # point DATABASE_URL at your Postgres
npm install
npx prisma migrate dev        # create tables
npm run db:seed               # demo family (safe to re-run)
npm run dev                   # http://localhost:3000
```

## Tests

```bash
npm test
```

Behaviour tests for the server rules (Vitest). They need no Sarvam key and no database.

## How it's built

Next.js (App Router, TypeScript) · Postgres + Prisma · Tailwind · Leaflet + OpenStreetMap · Sarvam AI for speech-to-text, understanding and text-to-speech (server-side only).

- [PRD.md](PRD.md): what it does and why
- [ARCHITECTURE.md](ARCHITECTURE.md): modules, API, data model
- [TECH_STACK.md](TECH_STACK.md): libraries and Sarvam endpoints
- [NINAIVU_IMPLEMENTATION_PLAN.md](NINAIVU_IMPLEMENTATION_PLAN.md): build order

Map data © OpenStreetMap contributors.
