# Ninaivu — Round 2 rules checklist

Every Build for Bharat Round 2 rule, the decision that satisfies it, and how to check it before submitting.
Source: the dashboard's "Build requirements" panel and Round 2 FAQ (read 28–29 Nov 2026).

Status: ✅ decided and in the docs · ☐ to check before submit

## 1 · Code on GitHub

| # | Rule | Our decision | Check before submit |
|---|---|---|---|
| 1.1 | Repo is **public** | Public GitHub repo; stays public until Round 2 results (2 Dec), or until Round 3 ends if shortlisted | ☐ Open the repo in a private/incognito window |
| 1.2 | Has `docker-compose.yml`; one command starts the app | Two services: `app` (Next.js) and `db` (postgres:16) | ☐ `docker compose up` from a fresh clone |
| 1.3 | A port is mapped and opening it shows **your app, not a default page** | `app` maps `3000:3000`; `/` renders the Ninaivu home screen | ☐ `http://localhost:3000` shows the family list + mic button |
| 1.4 | Starts and shows its **main screen without any secret keys** | Sarvam key optional → "Sarvam key not set" banner + typed flow. OpenStreetMap needs no key. No hosted Supabase/Firebase. `/` opens the demo family — **no login wall** | ☐ Run with no `SARVAM_API_KEY`: home screen loads, banner shows, typed errand works |
| 1.5 | `.env.example` with placeholders; app **starts without a `.env` file** | `.env.example` lists every variable. Compose uses `${VAR:-default}`; **no `env_file:`** line | ☐ `ls .env` → not found, and startup still succeeds |
| 1.6 | Own code written during the hackathon, ~300+ lines; not a lightly edited template | Bare `create-next-app` + our own modules (voice, errands, places, arrivals, auth); small commits from 29 Nov | ☐ `git log` shows the work; no copied starter app |
| 1.7 | Don't commit real keys (FAQ) | Keys only in Railway's settings and local `.env` (git-ignored) | ☐ Search the repo for `sk_`, `api-subscription-key` values, `.env` |
| 1.8 | Any tech stack, as long as it runs with Docker Compose (FAQ) | Next.js + Postgres + Prisma | ✅ |

**Startup gotchas that would fail 1.2–1.5** (all in the implementation plan, step 1):
- `db` publishes no host port, so it can't clash with a Postgres already running on the judges' machine.
- `app` waits for the `db` healthcheck before migrating.
- Prisma's engine needs OpenSSL in the runtime image and the right `binaryTargets`.
- Base images (`node:22-slim`, `postgres:16`) run on both Intel and ARM machines.

## 2 · Demo video

| # | Rule | Our decision | Check |
|---|---|---|---|
| 2.1 | YouTube, **public or unlisted** (Vimeo/Drive rejected) | Unlisted YouTube | ☐ Link opens while logged out |
| 2.2 | **3 minutes or less** | Aim for 2:50 | ☐ Check the length shown on YouTube |
| 2.3 | Shows the product working | Full Tamil flow live on two phones, then Hindi | ☐ Every step is real, not a mock-up |

## 3 · Pitch deck (PDF)

| # | Rule | Our decision | Check |
|---|---|---|---|
| 3.1 | PDF, ≤ 30 pages, ≤ 10 MB (FAQ) | Short text-first deck | ☐ File size and page count |
| 3.2 | Words are read, not pictures | Every key point written as text; screenshots only as extras | ☐ Deck still makes sense with images removed |
| 3.3 | Problem and solution | PRD §1–2 | ☐ |
| 3.4 | Who it's for **and how many** | PRD §3 + sourced numbers for Tamil- and Hindi-speaking smartphone households | ☐ Every number has a source |
| 3.5 | What it depends on, and what if it gets costly or stops | Sarvam (speech, LLM, voice), OpenStreetMap, hosting — with fallbacks (typed flow, configurable models, second provider) | ☐ |
| 3.6 | Launch plan | Tamil Nadu families via WhatsApp and residents' associations → Android app → Hindi-speaking states | ☐ |

## 4 · Live link (optional bonus)

| # | Rule | Our decision | Check |
|---|---|---|---|
| 4.1 | Anyone can try it | Railway; `/` opens the demo family, so judges skip sign-up | ☐ Open in incognito on a phone |
| 4.2 | Same prototype as the repo (FAQ) | Railway deploys from the same GitHub repo | ☐ Live commit matches `main` |
| 4.3 | Reachable during evaluation; you host it | Keep it running at least until 2 Dec | ☐ Check on 1 and 2 Dec |
| 4.4 | Never a reason to fail | Submission doesn't depend on it | ✅ |

## 5 · Submission

| # | Rule | Check |
|---|---|---|
| 5.1 | One submission per team; only once; by **30 Nov, 11:59 pm IST** | ☐ Submit by the evening, not at the deadline |
| 5.2 | Links and deck are checked about a minute after Submit; failures return it to draft with an email | ☐ Watch the inbox right after submitting; fix and resubmit before the deadline |
| 5.3 | A draft never submitted is auto-submitted at the deadline | ☐ Fill in the draft early so the auto-submit has everything |

## Decisions changed or ruled out because of these rules

| Earlier idea | Why it breaks a rule | Replaced by |
|---|---|---|
| React Native Android app | Can't be opened on a port from `docker compose up` (1.2, 1.3) | Mobile-first website; Android app in the launch plan |
| Hosted Supabase / Firebase | Needs keys to start; without a `.env` the app wouldn't work (1.4, 1.5) | Postgres in compose + own login; Supabase in the launch plan |
| Google Maps / Places | Needs a key (1.4) | OpenStreetMap + Leaflet |
| Login page as the first screen | Automated check might see only a login form, not the main screen (1.3, 1.4) | `/` opens the demo family directly |
| `env_file: .env` in compose | Compose errors when `.env` is missing (1.5) | `environment:` with `${VAR:-default}` |
| Publishing the db port | Can clash with the judges' local Postgres, so startup fails (1.2) | `db` stays internal |
| Video of exactly 3:00 | No margin under the limit (2.2) | Aim for 2:50 |

## Final pre-submit test (the dashboard's own tip)

Have a teammate on a different computer run:

```bash
git clone <repo-url> ninaivu-test && cd ninaivu-test && docker compose up --build
```

Then open `http://localhost:3000`. If the home screen appears with the "Sarvam key not set" banner and a typed errand can be added, the code part passes.
