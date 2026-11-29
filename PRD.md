# Ninaivu — Product Requirements Document

**Version:** Round 2 prototype · **Status:** Agreed · **Date:** 29 Nov 2026
**Hackathon:** Build for Bharat (Scaler × Wispr) · **Theme:** Everyday access for all
**Team:** Astra · **Submission deadline:** 30 Nov 2026, 11:59 pm IST

Related: [ARCHITECTURE.md](ARCHITECTURE.md) · [TECH_STACK.md](TECH_STACK.md) · [NINAIVU_IMPLEMENTATION_PLAN.md](NINAIVU_IMPLEMENTATION_PLAN.md)

---

## 1. Problem

Indian families remember errands at home but forget them at the place where they could be done. "If anyone goes near Pudupet, bring an egg tray — it's cheaper there." "Whoever goes to Tirupathur, visit the spectacles shop." These instructions live in someone's memory, a WhatsApp message, or a paper list, and nobody checks them at the right moment. The result is missed purchases, repeat trips, wasted time and money.

Existing reminder apps don't fit how these errands are actually made:

- They need typing, reading and menus — hard for elders and for people more comfortable speaking Tamil or Hindi than typing English.
- Their location reminders are personal. The family errand is for **whoever** happens to go there.
- They can't understand a natural, code-mixed sentence with a local place name.

## 2. Solution

**Ninaivu** (நினைவு, "memory") is a voice-first family errand assistant. A family member speaks an errand in their own language. Ninaivu understands the task, the place and who should do it, reads it back by voice, and saves it to the family's shared list. When any family member reaches that place, Ninaivu speaks the reminder to them in their language. They answer by voice, and the whole family sees who is getting it and when it is done.

**Voice is the product, not a feature:** creating, confirming, being reminded and responding are all done by speaking and listening.

## 3. Users

| User | Need | Why voice |
|---|---|---|
| **Elderly parent** (primary, often the one who asks) | Ask the family for something without calling each person | Typing and small menus are hard; speaking Tamil is natural |
| **Homemaker** coordinating the household | One shared list that reminds the right person at the right place | Hands are busy; speaking is faster than typing |
| **Working family member / commuter** (the one who goes) | Be told only when they're actually near the place | Hearing it while travelling beats reading a list |

Initial market: Tamil-speaking families in Tamil Nadu, then Hindi-speaking states. (Market-size figures for the deck are taken from public sources, not estimated here.)

## 4. Goals and non-goals

### Goals (Round 2)
1. One core voice flow works end to end: speak → confirm → shared list → arrive → spoken reminder → voice reply → family sees status.
2. Works in Tamil, Hindi and English (including code-mixed speech) for both speaking and listening.
3. Passes the hackathon's automated code check: public repo, `docker compose up` shows the main screen with no keys.
4. A live link where judges can try the real voice flow without signing up.
5. 3–5 real users complete the flow unaided.

### Non-goals (Round 2) — moved to the launch plan
Native Android app · background geofencing · volume-button trigger · push notifications · the AI reminder call (§11) · SMS/email one-time codes · offline drafts · analytics.

## 5. The core flow

> Amma (Tamil) creates an errand; Appa (Tamil) is the one who goes.

1. **Start.** Amma taps the big mic button, or the home-screen shortcut "🎙 Speak a reminder", which opens Ninaivu already recording.
2. **Speak.** "யாராவது புதுப்பேட்டை பக்கம் போனா ஒரு முட்டை ட்ரே வாங்கிட்டு வர சொல்லு." The transcript appears live with a recording indicator.
3. **Understand.** Ninaivu extracts: task = buy an egg tray · place = Pudupet · who = anyone · language = Tamil. It never invents a missing task or place.
4. **Confirm by voice.** Ninaivu speaks back in Tamil: Pudupet, 1 km, anyone, egg tray — save it? Amma says "ஆமாம்" ("yes"), or changes it by voice ("2 km", "Appa kitta mattum" — only Appa).
5. **Share.** The reminder appears on every family member's list within 3 seconds.
6. **Arrive.** Appa comes within 1 km of Pudupet — detected while Ninaivu is open, or by "Simulate arrival".
7. **Be reminded.** An alert appears and Ninaivu speaks in Appa's language: "நீங்க புதுப்பேட்டை பக்கத்துல இருக்கீங்க. வீட்டுக்கு முட்டை ட்ரே வாங்கணும். வாங்கிட்டு வர முடியுமா?"
8. **Respond by voice.** Appa says "சரி, வாங்கிட்டு வரேன்" ("Okay, I'll buy it"). The task becomes **Accepted** by Appa; everyone else sees "Appa is getting it". Later: "வாங்கிட்டேன்" ("Bought it") → **Done**.

## 6. Requirements

Priority: **Must** = submission fails without it · **Should** = expected in the demo · **Could** = only if time remains.

### 6.1 Voice errand creation
| ID | Requirement | Priority |
|---|---|---|
| V1 | Record an errand from a big mic button; show recording state and transcript | Must |
| V2 | Speech-to-text with auto language detection (Sarvam), code-mixed speech supported | Must |
| V3 | Extract task, place, assignee, language into a fixed structure; mark missing fields, never invent them | Must |
| V4 | Speak the read-back in the speaker's language and accept a spoken yes / no / change | Must |
| V5 | If speech is unclear or a field is missing, ask again by voice; after 2 failed tries, offer a pre-filled typed form | Must |
| V6 | Home-screen shortcut "Speak a reminder" opens straight into recording | Should |
| V7 | If several places match, read out the options and ask which one | Should |

### 6.2 Family list and status
| ID | Requirement | Priority |
|---|---|---|
| F1 | Shared family reminder list with status: Open, Accepted (by whom), Done | Must |
| F2 | Reminder goes to anyone by default, or to a named member | Must |
| F3 | First member to accept takes the errand; others see "<name> is getting it" | Must |
| F4 | All family screens update within 3 seconds | Must |
| F5 | Typed errand form (task, place, who) as fallback and for the no-key run | Must |
| F6 | "I can't buy it" (decline) and "Remind me later" (snooze 2 h) | Could |
| F7 | "What do I need to buy nearby?" answered by voice | Could |

### 6.3 Places and arrival
| ID | Requirement | Priority |
|---|---|---|
| P1 | "Simulate arrival" at any family place | Must |
| P2 | Spoken reminder in the recipient's language on arrival, after a one-time "Enable voice reminders" tap | Must |
| P3 | Voice reply classified as accept / done / later / decline and applied to the reminder | Must |
| P4 | Search places on OpenStreetMap, biased to the family's home town | Should |
| P5 | Map with a radius circle; radius 250 m – 2 km, default 1 km | Should |
| P6 | Saved "Family places", reused by name in later spoken errands | Should |
| P7 | Real arrival detection from the device's location while the site is open | Should |
| P8 | At most one alert per reminder per member per 4 hours, and 2 per day | Must |

### 6.4 Accounts and family
| ID | Requirement | Priority |
|---|---|---|
| A1 | Seeded demo family (Amma, Appa, Abishek, Didi) with a "Who am I?" switcher; `/` with no session opens it directly (no login wall) | Must |
| A2 | "Try the demo family" button on the login page | Should |
| A3 | Sign up / log in with email and password; choose preferred language | Should |
| A4 | Create a family group with a home town | Should |
| A5 | Invite members with a link, shared via WhatsApp; join from the link | Should |

### 6.5 Submission and operations
| ID | Requirement | Priority |
|---|---|---|
| S1 | `docker compose up` from a fresh clone, with no `.env`, shows the main screen on a mapped port | Must |
| S2 | No real keys in the repo; `.env.example` lists every variable | Must |
| S3 | With no Sarvam key: app runs, shows "Sarvam key not set", typed flow works | Must |
| S4 | Live link over HTTPS with the Sarvam key, reachable through evaluation (results 2 Dec) | Must |
| S5 | Public repo stays public until Round 2 results (or Round 3 end if shortlisted) | Must |

## 7. Non-functional requirements

- **Languages:** speaking in any Sarvam speech-to-text language; spoken replies in the 11 Sarvam text-to-speech languages (bn, en, gu, hi, kn, ml, mr, od, pa, ta, te). A member's preferred language is chosen from those 11. Tamil, Hindi and English are tested.
- **Latency:** spoken read-back within ~5 seconds of the speaker stopping, on the live link.
- **Recording length:** up to 25 seconds per utterance (Sarvam's real-time API is meant for audio under 30 seconds).
- **Privacy:** positions are checked against family places and discarded, never stored as history. Audio is not stored after transcription. The Sarvam key is used only on the server.
- **Accessibility:** large touch targets, high contrast, every spoken message also shown as text.
- **Devices:** Android Chrome (primary), desktop Chrome. Mic and location require HTTPS (or localhost).

## 8. Success metrics

### For the Round 2 submission
- Core flow passes on the live link in Tamil and Hindi.
- Automated check passes on the first submit.
- Real-user test: at least 4 of 5 people finish creating and responding to an errand by voice without help.

### For a pilot (deck, from the Round 1 impact plan)
Over a 3-month pilot with 50 families: ≥ 80 % of reminders created successfully by voice · ≥ 80 % of location reminders delivered during monitored visits · 25 % fewer forgotten errands vs each family's baseline · ≥ 70 % of families say coordinating errands got easier.

## 9. Dependencies and risks

| Dependency / risk | Impact | Mitigation |
|---|---|---|
| Sarvam API (speech, LLM, voice) — cost, rate limits, outage | Voice stops working | Typed flow always works; model names configurable; deck covers a second-provider fallback |
| OpenStreetMap search usage policy | Search blocked if abused | Server-side proxy, cache, 1 request/second, real User-Agent; saved Family places |
| Browser autoplay rules | Spoken reminder silently blocked | One-time "Enable voice reminders" tap |
| Websites can't track location in the background | Missed arrivals when the site is closed | Honest scope: tracking while open + simulate; native Android app in the launch plan |
| Mis-heard local place names | Wrong place saved | Voice read-back before saving; options read out when ambiguous; Family places matched first |
| AI reminder calls (final product): telephony cost, spam perception, call rules | Calls cost about ₹3–4 each; unwanted calls lose trust | Opt-in per member, calling hours, one call per errand per arrival, registered caller ID; notification and in-app speech remain the fallback (§11) |
| Automated check fails | Submission returned to draft | Clean-clone test before submit; submit early on 30 Nov |

## 10. Launch plan (for the deck)

1. **Pilot:** 50 Tamil-speaking families in Chennai and nearby towns, recruited through WhatsApp family groups and apartment residents' associations.
2. **Android app:** background geofencing, a volume-button triple-press to start speaking, push notifications, and the AI reminder call (§11): an agent phones the member who reaches the place.
3. **Grow:** Hindi-speaking states next, then the other Sarvam languages; shared family places for local markets and shops.

## 11. Final product: the AI reminder call

Not part of the Round 2 prototype; it ships with the Android app (launch plan, phase 2). In Round 2 the same reminder is spoken in the browser on arrival.

**What it is.** When a member reaches an errand's place, an AI voice agent phones them, speaks the reminder in their language, and holds a short conversation. Whatever they say ends in the same server call as tapping Accept, Done, Later or Decline.

**Why.** A ringing phone is the one alert every elder already knows how to answer: no screen, no unlocking, no app. It also reaches members on a two-wheeler with earphones, in a noisy market, or with the phone in a bag, where notifications are missed.

**Flow** (continuing §5 from step 6):
1. Appa's Android app detects, in the background, that he is within 1 km of Pudupet and sends one position to the server.
2. The server checks in a transaction: the reminder is Open (or Snoozed and due), Appa is an allowed recipient, the cooldown (P8) has passed, Appa has turned on reminder calls, and it is calling hours.
3. The server asks the voice-agent provider to call Appa's verified number, passing only the reminder text, his name, language and the reminder ID.
4. The agent speaks: "நீங்க புதுப்பேட்டை பக்கத்துல இருக்கீங்க. அம்மா ஒரு முட்டை ட்ரே வாங்கிட்டு வர சொன்னாங்க. வாங்கிட்டு வர முடியுமா?"
5. Appa answers: "சரி, வாங்கிட்டு வரேன்". The agent calls Ninaivu's reply tool → the reminder becomes **Accepted** by Appa; the family sees "Appa is getting it". If another member accepted first while the phone rang, the agent says so and ends the call.
6. If the call is not answered or is cut, the server sends a push notification instead; nothing is retried by phone for that arrival.

| ID | Requirement | Priority |
|---|---|---|
| C1 | Each member turns reminder calls on for themselves and verifies their phone number; off by default | Launch |
| C2 | Calls only within calling hours (default 7 am – 9 pm, set per family) | Launch |
| C3 | At most one call per reminder per member per arrival; calls count towards the P8 cooldown | Launch |
| C4 | The agent speaks in the member's language and answers questions only from the saved errand; it never invents details | Launch |
| C5 | The outcome (accept / done / later / decline / no answer) goes through the same server rules as the app, including first-accept-wins | Launch |
| C6 | No call audio or recording is stored; only the outcome and call duration | Launch |
| C7 | "Stop calling me" said on a call turns calls off for that member | Launch |
| C8 | Unanswered or failed call → push notification fallback | Launch |

**Dependencies.** Sarvam Voice Agents (formerly Samvaad) for outbound calls in 11 Indian languages, from ₹3 per minute, with a telephony provider (Exotel, Twilio or Plivo) for the number and minutes. Estimated ₹3–4 per answered call of under a minute.

**Compliance.** Calls go only to members who opted in, from a registered caller ID, following India's rules for service calls (TRAI). The family admin cannot turn calls on for someone else.
