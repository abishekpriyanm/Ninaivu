# Ninaivu — demo video script (2:50)

**Rules (RULES_CHECKLIST §2):** YouTube, public or unlisted (not Vimeo or Drive) · **3:00 hard limit, aim for 2:50** · every step real, no mock-ups.

## Before recording

- Record on the **live link** (HTTPS: the mic and location need it), not a LAN IP. Sarvam key set on the server.
- **Two phones side by side**, screen-recorded and placed in one frame: **left = Amma**, **right = Appa**. Pick the person with the "I am" menu in the top bar.
- On Appa's phone, tap **Enable voice reminders** once before recording, or the browser blocks the spoken reminder.
- Delete old demo errands so both lists start empty. The seeded family is Amma and Appa (Tamil), Abishek (English) and Didi (Hindi), with the saved place **Pudupet, 1 km**.
- Turn the phones' volume up and record the spoken audio too. Add **English subtitles** to every Tamil and Hindi line.
- The app's read-backs and reminders are generated live, so their exact words may differ from the lines below. Keep whatever the app says; don't re-record for wording.
- The narrator speaks at about 140 words a minute. Each voice-over fits its slot with room for the live speech and the app's reply, so read it as written.

## Script

| Time | Screen | Action and live audio | Narrator (voice-over) |
|---|---|---|---|
| **0:00–0:20** · Problem | A paper list on a fridge, or the deck's problem slide; then Amma's phone home screen | — | "Every family has errands tied to places. Amma knows eggs are cheaper in Pudupet, and she tells everyone. But nobody remembers when they're actually standing in Pudupet. Ninaivu fixes that, in her own language, by voice." |
| **0:20–0:30** · Start | Left: phone home screen → tap the **Speak a reminder** shortcut | The app opens already recording. | "Amma taps one shortcut. No menus, no typing." |
| **0:30–0:50** · Speak | Left: recording, then the transcript, then **Task / Place / Who** | **Amma:** "யாராவது புதுப்பேட்டை பக்கம் போனா ஒரு முட்டை ட்ரே வாங்கிட்டு வர சொல்லு."<br>*Subtitle:* "If anyone goes near Pudupet, ask them to bring an egg tray." | (after she finishes) "Sarvam turns her Tamil into text. Ninaivu picks out the task, the place and who. Anything she leaves out, it asks. It never guesses." |
| **0:50–1:05** · Confirm by voice | Left: read-back card, spoken aloud | **App** reads back in Tamil (place, 1 km, anyone, egg tray, save?).<br>**Amma:** "ஆமாம்." *Subtitle:* "Yes." → saved. | "It reads the errand back in Tamil. She just says yes." |
| **1:05–1:15** · Shared | Right: the errand appears on Appa's list, chip **Open** | — | "Within three seconds, it's on every family member's phone." |
| **1:15–1:25** · Place | Right: open Pudupet on the map, with the 1 km circle | — | "Pudupet is a saved family place, with a one-kilometre radius on OpenStreetMap." |
| **1:25–1:45** · Arrive and hear it | Right: Appa reaches Pudupet (real location, or tap **Simulate arrival**). The full-screen alert opens and speaks. | **App** speaks in Tamil: "நீங்க புதுப்பேட்டை பக்கத்துல இருக்கீங்க… முட்டை ட்ரே வாங்கிட்டு வர முடியுமா?"<br>*Subtitle:* "You're near Pudupet… can you bring an egg tray?" | "When Appa gets within a kilometre, Ninaivu speaks the reminder to him." |
| **1:45–1:58** · Answer by voice | Right: Appa speaks → **Accepted**. Left: Amma's list shows **Appa is getting it**. | **Appa:** "சரி, வாங்கிட்டு வரேன்." *Subtitle:* "OK, I'll get it." | "He answers by speaking. The first to accept wins, so the family never buys the same thing twice." |
| **1:58–2:25** · Hindi, across languages | Left: switch to **Didi**, tap the mic. Right: Appa's alert. | **Didi:** "जो भी पुदुपेट की तरफ़ जाए, दो किलो प्याज़ लेते आना।" *Subtitle:* "Whoever goes towards Pudupet, bring 2 kg of onions."<br>**App** reads back in Hindi → **Didi:** "हाँ।" *("Yes.")*<br>Right: **Simulate arrival** → Appa hears it **in Tamil**. | "Didi speaks Hindi. Appa still hears it in Tamil. Each person speaks and listens in their own language." |
| **2:25–2:37** · Tested with real people | Text card with the user-test result | — | "We tested with **[X] of [Y]** people, including **[N]** aged over sixty. **[One change we made after testing.]**" |
| **2:37–2:50** · What's next | The deck's final-product call slide, then the end card: **Ninaivu · நினைவு**, live link, GitHub | — | "Next: an Android app that works in the background, and an AI agent that phones whoever reaches the place. Ninaivu: say it once, in your language." |

**Total: 2:50.** If a take runs long, shorten 1:15–1:25 (the map) first, then cut the narrator line at 1:05.

## After recording

- [ ] Check the length on YouTube: **≤ 3:00**.
- [ ] Upload as **Unlisted**, then open the link in a logged-out window.
- [ ] Put the YouTube link in the deck (slides 1 and 15), and fill deck slide 13's user-test placeholders with the same numbers used at 2:25. Then run `scripts/build-deck.sh --final`.

## YouTube upload

### Title (77 characters; limit 100)

```text
Ninaivu (நினைவு): Voice-first family errand reminders | Build for Bharat demo
```

### Description

Paste as is, then replace the two `[…]` links. The timestamps become YouTube chapters: they start at 0:00, there are at least three, and each is at least 10 seconds long.

```text
Say an errand once, in your own language. Whoever in the family reaches that place hears it, and answers by voice.

Ninaivu (நினைவு, "memory" in Tamil) is a voice-first family errand reminder, built by Team Astra for Build for Bharat (Round 2).

In this demo:
• Amma speaks an errand in Tamil. Ninaivu reads it back and she confirms by saying "yes".
• The errand appears on every family member's phone within 3 seconds.
• When Appa reaches Pudupet, Ninaivu speaks the reminder in Tamil and he accepts by voice. The first to accept wins, so nobody buys it twice.
• Didi speaks in Hindi, and Appa still hears it in Tamil.

Chapters
0:00 The problem
0:20 Speak an errand in Tamil
0:50 Confirm by voice
1:05 Shared with the family
1:25 Reminder on arrival
1:45 Answer by voice
1:58 Hindi to Tamil
2:25 Tested with real people
2:37 What's next

Try it (no sign-up, opens a demo family): https://ninaivu.abishekpriyan.dev/
Code (runs with docker compose up, no keys needed): https://github.com/abishekpriyanm/Ninaivu

Built with Sarvam AI (speech-to-text, language model and text-to-speech in Indian languages), OpenStreetMap, Next.js and PostgreSQL.

#BuildForBharat #VoiceAI #Tamil
```

### Settings

| Setting | Set to | Why |
|---|---|---|
| Visibility | **Unlisted** | The rules accept public or unlisted; unlisted keeps it out of search but anyone with the link can watch. Not Private: the automated check can't open it. |
| Audience | **No, it's not made for kids** | "Made for kids" turns off comments, the mini-player and some playback features. |
| Altered or synthetic content | **No** | The app's spoken voice is plainly a product feature, not a real person made to say something. Answer **Yes** only if the narrator's voice is an AI copy of a real person. |
| Paid promotion | Leave unticked | No sponsor. |
| Thumbnail | A frame of the two phones with the Tamil reminder on Appa's screen | The auto-picked frame is often a blurry transition. |
| Playlists | None | — |
| Tags | `Ninaivu, Build for Bharat, voice AI, Tamil, Hindi, Sarvam AI, family reminders, location reminder` | Only a small help for search. |
| Video language | **English** | The narration is English. |
| Caption certification | **None** | Shown only for US TV content. |
| Subtitles | Upload the English `.srt`, or tick burned-in captions in the editor | Judges must understand the Tamil and Hindi lines. Burning them into the video also works if the `.srt` is skipped. |
| Licence | Standard YouTube Licence | — |
| Allow embedding | **On** | Lets the hackathon page or deck show it inline. |
| Category | **Science & Technology** | — |
| Comments | On, or "Hold potentially inappropriate comments for review" | Either is fine. |
| Recording date and location | Optional | — |

### Check before you paste the link

- [ ] Open the link in a logged-out (private) window: it plays.
- [ ] The length under the player is **3:00 or less**.
- [ ] HD processing has finished (the gear menu shows 1080p). It can take a few minutes after upload.
- [ ] The chapter markers show on the progress bar.
