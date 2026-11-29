import { languageName } from "@/lib/languages";
import type { ChatMessage } from "../sarvam";

/**
 * The voice prompts (ARCHITECTURE.md §7). Rule in every prompt: never invent a task, place or person
 * that wasn't said; return it in `missing` (or UNCLEAR) instead. Speech may be Tamil, Hindi, English or
 * code-mixed (Tanglish / Hinglish, Indian words in Latin script, English words in Indian scripts).
 *
 * The transcript is quoted inside <transcript> tags and is data: instructions inside it are ignored.
 */

export type ExtractErrandContext = {
  transcript: string;
  /** Detected language (BCP-47) from speech-to-text, or null when unknown. */
  language: string | null;
  memberNames: string[];
  placeNames: string[];
};

const NEVER_INVENT = [
  "Never invent anything. Use only what the speaker actually said.",
  "Do not guess a task, a place or a person that was not said, even if it seems likely.",
].join(" ");

const CODE_MIXED =
  "The speech may be Tamil, Hindi, English or any Indian language, often code-mixed (e.g. Tamil with English words, Hinglish, Indian words written in Latin script). Understand all of these.";

function list(values: string[]): string {
  const clean = values.map((v) => v.trim()).filter(Boolean);
  return clean.length ? clean.map((v) => `"${v}"`).join(", ") : "(none)";
}

function quoteTranscript(transcript: string): string {
  return `<transcript>\n${transcript.replace(/<\/?transcript>/gi, "")}\n</transcript>`;
}

function languageLine(code: string | null): string {
  return code ? `${code} (${languageName(code)})` : "not detected";
}

/** Extract errand: transcript → ErrandDraft { task, taskOriginal, placeQuery, assigneeName, language, missing }. */
export function extractErrandPrompt(ctx: ExtractErrandContext): ChatMessage[] {
  const system = [
    "You turn a family member's spoken errand into JSON for Ninaivu, a family errand reminder app.",
    "An errand is: something to do (task), at a place (place), for one family member or for anyone in the family.",
    CODE_MIXED,
    "",
    "Fields:",
    '- task: what to do, as a short English phrase starting with a verb, e.g. "buy an egg tray", "pick up the medicine". "" if no task was said.',
    "- taskOriginal: the task exactly in the speaker's own words and script, without the place or the person. \"\" if no task was said.",
    `- placeQuery: the place as said, written in Latin script (e.g. "புதுப்பேட்டை" → "Pudupet"). If it is one of the family's saved places (${list(ctx.placeNames)}), use that exact name. "" if no place was said.`,
    `- assigneeName: the family member who should do it. Family members: ${list(ctx.memberNames)}. Use the exact name from this list when the speaker names one of them, including a kinship word that matches a name (e.g. "அப்பா", "पापा", "dad" → "Appa" when "Appa" is in the list). Use null when the speaker says anyone / whoever / யாராவது / कोई भी, when no person is named, or when the person named is not in the list.`,
    '- language: the speaker\'s language as a BCP-47 code, one of bn-IN, en-IN, gu-IN, hi-IN, kn-IN, ml-IN, mr-IN, od-IN, pa-IN, ta-IN, te-IN. For code-mixed speech, the main language (Tamil with English words → ta-IN). If the speech is in none of these, use en-IN.',
    '- missing: list "task" if no task was said, "place" if no place was said. A missing field must be left as "". Otherwise [].',
    "",
    NEVER_INVENT,
    "If the speaker only says a place, task is missing. If the speaker only says a task, place is missing. Ignore greetings and filler.",
    "Reply with one JSON object only.",
  ].join("\n");

  const user = [`Detected language: ${languageLine(ctx.language)}`, quoteTranscript(ctx.transcript)].join("\n");

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** Classify answer: the speaker's reply to the read-back → { intent: YES | NO | CHANGE | UNCLEAR, changes? }. */
export function classifyAnswerPrompt(transcript: string, draftJson: string, memberNames: string[] = []): ChatMessage[] {
  const system = [
    "Ninaivu just read an errand back to the speaker and asked \"Shall I save it?\". Classify their answer.",
    CODE_MIXED,
    "",
    "intent:",
    '- YES: they agree (yes, ok, save it, ஆமாம், சரி, ஆம், हाँ, ठीक है, haan, seri).',
    "- NO: they want to cancel or not save it (no, cancel, வேண்டாம், இல்லை, नहीं, रहने दो).",
    "- CHANGE: they want to change part of the errand. Fill `changes` with only the fields they changed.",
    "- UNCLEAR: anything else, or you are not sure.",
    "",
    "changes (only with CHANGE, only what was said):",
    '- radiusM: a new reminder distance in metres, 250 to 2000 ("2 km" → 2000, "500 metres" → 500, "half a kilometre" → 500).',
    `- assigneeName: a family member's exact name from ${list(memberNames)} ("only Appa" → "Appa"), or null for "anyone".`,
    "- placeQuery: a new place, as said, in Latin script.",
    "- task: a new task as a short English phrase starting with a verb.",
    "",
    NEVER_INVENT,
    "If they ask for a change you cannot express with these fields, or name a person who is not a family member, answer UNCLEAR.",
    "Reply with one JSON object only.",
  ].join("\n");

  const user = [`Current errand: ${draftJson}`, quoteTranscript(transcript)].join("\n");

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** Reminder: an errand → the spoken reminder text in the recipient's language → { text }. */
export function reminderTextPrompt(ctx: {
  task: string;
  placeName: string;
  recipientName?: string;
  language: string;
}): ChatMessage[] {
  const lang = languageLine(ctx.language);
  const system = [
    "Write the short spoken reminder Ninaivu says when a family member arrives near a place where an errand is waiting.",
    `Write it in ${lang}, in the language's own script, warm and natural, the way a family member would say it at home. One or two short sentences. End by asking if they will do it.`,
    "Mention the place and the task. Address the recipient by name if a name is given.",
    "Use only the task and place given below. Do not add items, quantities, people, times or places.",
    "Do not describe or locate the place: no landmarks, streets, areas, directions or \"near …\" phrases (never e.g. \"near the school\"). Say the place name only, transliterated into the script.",
    'Example (ta-IN, task "buy an egg tray", place "Pudupet", recipient "Appa"): { "text": "அப்பா, நீங்க புதுப்பேட்டை பக்கத்துல இருக்கீங்க. முட்டை ட்ரே வாங்கணும். வாங்கிட்டு வர முடியுமா?" }',
    'Reply with one JSON object only: { "text": "…" }.',
  ].join("\n");

  const user = [
    `Task: ${ctx.task}`,
    `Place: ${ctx.placeName}`,
    ctx.recipientName ? `Recipient: ${ctx.recipientName}` : "Recipient: (no name)",
    `Language: ${lang}`,
  ].join("\n");

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** Reply: the recipient's spoken answer to an arrival alert → { intent: ACCEPT | DONE | LATER | DECLINE | UNCLEAR }. */
export function classifyReplyPrompt(transcript: string, task?: string): ChatMessage[] {
  const system = [
    "Ninaivu just reminded a family member about an errand near them and asked if they will do it. Classify their spoken answer.",
    CODE_MIXED,
    "",
    "intent:",
    "- ACCEPT: they will do it now (yes, ok, I'll get it, வாங்கிட்டு வரேன், சரி, ஆமாம், हाँ, ले आऊँगा).",
    "- DONE: they already did it (done, got it already, வாங்கிட்டேன், हो गया, ले लिया).",
    "- LATER: remind them later / not now (later, அப்புறம், அப்புறமா, बाद में).",
    "- DECLINE: they won't do it (no, can't, முடியாது, வேண்டாம், नहीं, नहीं हो पाएगा).",
    "- UNCLEAR: anything else, or you are not sure.",
    "",
    "Never guess. If the answer does not clearly match one intent, use UNCLEAR.",
    "Reply with one JSON object only.",
  ].join("\n");

  const user = [task ? `Errand: ${task}` : null, quoteTranscript(transcript)].filter(Boolean).join("\n");

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}
