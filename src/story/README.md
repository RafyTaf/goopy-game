# Goopy Game — Story & Dialogue Authoring Guide

This folder contains the data-driven dialogue and story-choice system for Goopy Game.

## Protagonist Philosophy: Non-Verbal Goopy

**Goopy is a non-verbal, expression-driven protagonist** (Zelda / GTA Online style).
- Goopy **never speaks full words or sentences**. His "voice" is the player's choices and his physical reactions.
- Player choices should be written as **short intents or minimal action cues** (e.g. `Help him up`, `Roll eyes & scoff`, `Wave bye & leave`).
- When a choice is picked, Goopy's reaction node displays an **emote / expression** (e.g. `*annoyed grunt*` with `emote: "ANNOYED"`) and triggers a vocal slot (`goopyVocal`) from `public/sfx/voice_manifest.json` (which falls back silently until Goopy's final voice is chosen).

## Dialogue Options Philosophy

When writing player choices in a conversation:
1. **Jerk / Sarcastic + Helpful / Kind:** Give Goopy a contrasting pair — usually a rude, sarcastic, or dismissive reaction alongside a helpful or kind one.
2. **Occasional Early Exit ("Bye"):** Where it makes natural sense (not on every single turn — use judgment), include a way to wave off / say bye and leave the conversation early.
3. **Minor vs Major Choices:**
   - **Minor choices** shape the immediate reaction and can set small flavor flags (e.g. `pip_tone: 'helpful' | 'jerk'`, `pip_left_early: true`).
   - **Major chapter decisions** set `major: true` (and optional `majorTag: 'CHAPTER DECISION'`). They render with a gold frame, display a *"This will be remembered"* toast, and persist in `StoryState` (`localStorage`) for later chapters.

## Files

- `src/story/types.ts` — TypeScript interfaces (`DialogueScene`, `DialogueNode`, `DialogueChoice`, `NpcAnimMood`, `GoopyVocalSlot`).
- `src/story/StoryState.ts` — Persistent flags and major-decision log in `localStorage`.
- `src/story/dialogues/engineBayCaptive.ts` — Pip's Engine Bay rescue scene (currently marked `placeholder: true`).
- `public/sfx/voice_manifest.json` — Voice-line manifest mapping `voiceLineId` and `goopyVocals` slots to MP3 paths.

## Adding or Editing a Scene

1. Export a `DialogueScene` object with `startNodeId` and a `nodes` map.
2. Set `npcMood` on each node (`'Talk'`, `'Talk_Gesture'`, `'Listen_React'`, `'Wave'`, `'Nervous'`, `'Idle_HoldSide'`, `'Idle_RubWrists'`, `'Idle_Sigh'`, etc.).
3. For recorded NPC lines, set `voiceLineId` to match an `id` in `public/sfx/voice_manifest.json`.
4. For Goopy reaction nodes, set `speaker: 'goopy'`, write an emote in `text` (like `*sleepy affirmative chirp*`), set `emote`, and optionally set `goopyVocal`.
