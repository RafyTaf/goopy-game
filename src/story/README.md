# Goopy Game Story & Dialogue System

This folder holds the data-driven dialogue trees and persistent story state (`StoryState`) for Goopy Game.

## Architecture

- `src/story/types.ts` — TypeScript interfaces for speakers, dialogue scenes, nodes, choices, conditions, and effects.
- `src/story/StoryState.ts` — Persistent story flags, recorded choices, and completed dialogue IDs saved automatically to `localStorage` (`goopy_story_state_v1`).
- `src/story/dialogues/` — Individual dialogue scenes (currently `engineBayCaptive.ts`, marked `placeholder: true` for Raphael to rewrite).
- `src/ui/Dialogue.ts` — Classic bottom dialogue box with Blender speaker portraits, typewriter text, synthesized blip SFX, touch-friendly choice buttons, and weighty gold presentation for major choices.

## Adding or Editing Dialogue

Each scene is a `DialogueScene` object with a `startNodeId` and a map of `nodes`:

```ts
export const MY_SCENE: DialogueScene = {
  id: 'chapter_1_bridge',
  title: 'Bridge Decision',
  startNodeId: 'intro',
  nodes: {
    intro: {
      id: 'intro',
      speaker: 'pip',          // key from SPEAKERS
      npcMood: 'Talk',         // 'Idle' | 'Talk' | 'Wave' | 'Nervous'
      text: 'The reactor is overloaded! What do we do?',
      choices: [
        // Minor choice: changes immediate response only
        {
          id: 'joke',
          label: 'Have you tried turning it off and on?',
          next: 'pip_laughs',
        },
        // Major decision: gold frame, brief pause, "This will be remembered" toast, saved to StoryState
        {
          id: 'vent_core',
          label: 'Vent the reactor into space.',
          major: true,
          majorTag: 'CHAPTER DECISION',
          effects: [{ setFlag: 'chapter1_vented_core', value: true }],
          next: 'vent_outcome',
        },
      ],
    },
    pip_laughs: {
      id: 'pip_laughs',
      speaker: 'pip',
      npcMood: 'Wave',
      text: 'Very funny! Seriously though, grab the lever!',
      next: null, // ends dialogue
    },
    vent_outcome: {
      id: 'vent_outcome',
      speaker: 'pip',
      npcMood: 'Nervous',
      text: 'Whoa—that worked, though half the fleet definitely saw that.',
      next: null,
    },
  },
};
```

## Conditions & Persistent Flags

You can gate choices or nodes on earlier flags stored in `storyState`:

```ts
condition: { flag: 'chapter1_vented_core', equals: true }
```

- **Minor choices** (`major` omitted or `false`): keep normal styling and only alter the current conversation or flavor flags.
- **Major decisions** (`major: true`): display a gold-trimmed card with an icon, pause briefly for weight, trigger a *"This will be remembered"* toast, and persist both the choice and its `effects` flags in `localStorage`.

## Portraits

Add new 256×256 PNG speaker portraits to `public/portraits/` and register them in `SPEAKERS` (with a custom `accentColor` and `blipHz` pitch for their typewriter voice).
