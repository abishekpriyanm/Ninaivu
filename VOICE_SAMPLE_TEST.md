# Voice sample test: live app, 30 Nov 2026

**What was tested:** spoken errand → speech-to-text → errand understanding → place matching, on the live app (`https://ninaivu.abishekpriyan.dev`, `POST /api/voice/draft`, as the demo family's Amma).

**How:**
1. Each sentence was turned into speech with Sarvam text-to-speech (`scripts/sarvam-smoke.ts --tts`, bulbul:v3).
2. The WAV file was sent to the live endpoint as a visitor.
3. The returned draft was compared with what the sentence actually says.

Drafts only, so nothing was saved to the family list.

**Limits:**
- The voices are synthetic, not people, so real accents and background noise are not covered.
- 12 clips is a sample, not a benchmark.
- A test with real family members is the next step.

## Results

| # | Spoken (language) | Transcript returned | Task | Place | Who | Missing | Correct? |
|---|---|---|---|---|---|---|---|
| ta1 | யாராவது புதுப்பேட்டை பக்கம் போனா ஒரு முட்டை ட்ரே வாங்கிட்டு வர சொல்லு. (Tamil) | same | buy an egg tray | Pudupet (family place) | anyone | — | ✅ |
| ta2 | அப்பா திருப்பத்தூர் போனா கண்ணாடி கடையில என் கண்ணாடியை வாங்கிட்டு வரணும். (Tamil) | same | buy my glasses | Tirupattur (family place) | Appa | — | ✅ |
| ta3 | மயிலாப்பூர் பக்கம் போனா ரெண்டு முழம் மல்லிகைப் பூ வாங்கிட்டு வாங்க. (Tamil) | same ("மைலாப்பூர்") | buy 2 **muranam** of jasmine flowers | Mylapore (2 map choices read out) | anyone | — | ❌ unit wrong in the English summary (முழம் = muzham); Tamil original kept |
| ta4 | Pudupet pakkam pona oru dozen banana vaangittu vaa. (Tanglish) | in Tamil script | buy a dozen bananas | Pudupet (family place) | anyone | — | ✅ |
| ta5 | ஒரு முட்டை ட்ரே வாங்கிட்டு வா. (Tamil, no place) | same | buy an egg tray | — | anyone | place | ✅ asked, not invented |
| hi1 | जो भी पुदुपेट की तरफ़ जाए, दो किलो प्याज़ लेते आना। (Hindi) | same | buy 2 kg onions | Pudupet (family place) | anyone | — | ✅ |
| hi2 | दीदी, टी नगर जाओ तो मेरी दवाई ले आना। (Hindi) | same | pick up the medicine | T Nagar (map choices) | Didi | — | ✅ |
| hi3 | Koi bhi Pudupet jaaye toh ek egg tray le aana. (Hinglish) | in Devanagari | buy an egg tray | Pudupet (family place) | anyone | — | ✅ |
| hi4 | जो भी पुदुपेट जाए, वहाँ से कुछ ले आना। (Hindi, no clear task) | same | — | Pudupet (family place) | anyone | task | ✅ asked, not invented |
| en1 | If anyone goes to Pudupet, buy an egg tray. (English) | same | buy an egg tray | Pudupet (family place) | anyone | — | ✅ |
| en2 | Appa, when you pass Adyar, pick up the parcel from the post office. (English) | same | pick up the parcel from the post office | Adyar (map choices) | Appa | — | ✅ |
| en3 | Whoever goes to T Nagar, get two kilos of rice. (English) | same | get 2 kilos of rice | T Nagar (map choices) | anyone | — | ✅ |

## Summary

| Check | Result |
|---|---|
| Errand understood fully | **11 / 12** |
| Language detected | 12 / 12 |
| Place found | 11 / 11 that named one (7 saved family places, 4 offered as OpenStreetMap choices read aloud) |
| Who should do it | 12 / 12 (3 named people, 9 "anyone") |
| Missing place or task asked for, not invented | 2 / 2 |

## Speed (round trip from our laptop, including the spoken read-back)

ta1 90.3 s · ta2 34.8 s · ta3 17.5 s · ta4 13.6 s · ta5 7.9 s · hi1 7.9 s · hi2 12.2 s · hi3 7.7 s · hi4 11.8 s · en1 15.6 s · en2 10.3 s · en3 13.1 s

The first request after the app had been idle took 90 s. After that the median was 12.2 s (range 7.7–34.8 s).

## What to fix next

1. **Speed.** Keep the server warm so the first request isn't slow. Time each step (speech-to-text, language model, read-back speech), then try a faster model through `SARVAM_LLM_MODEL`.
2. **Local units.** Tell the extraction prompt to keep local measures such as முழம் (muzham) as they are rather than translating them.
