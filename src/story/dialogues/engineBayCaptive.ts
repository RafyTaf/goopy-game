// ============================================================================
// PLACEHOLDER DIALOGUE — Engine Bay Captive NPC ("Pip")
// Raphael will rewrite this scene later. Keep it light, charming, and
// true to Goopy's sleepy, chill vibe. No big lore or major decisions yet.
// ============================================================================

import type { DialogueScene, DialogueSpeaker } from '../types';

export const SPEAKERS: Record<string, DialogueSpeaker> = {
  goopy: {
    id: 'goopy',
    name: 'GOOPY',
    role: 'SPACE BRAWLER',
    portrait: 'portraits/goopy.png',
    accentColor: '#f87171',
    blipHz: 260,
  },
  pip: {
    id: 'pip',
    name: 'PIP',
    role: 'SHIP ENGINEER',
    portrait: 'portraits/npc_captive.png',
    accentColor: '#38bdf8',
    blipHz: 490,
  },
};

export const ENGINE_BAY_CAPTIVE_SCENE: DialogueScene = {
  id: 'engine_bay_captive_placeholder',
  title: 'Engine Bay Rescue (Placeholder)',
  placeholder: true,
  startNodeId: 'pip_relief',
  nodes: {
    pip_relief: {
      id: 'pip_relief',
      speaker: 'pip',
      npcMood: 'Wave',
      text: "Whoa—you actually knocked 'em out! My wrists were starting to go numb in those cuffs.",
      next: 'goopy_chill',
    },
    goopy_chill: {
      id: 'goopy_chill',
      speaker: 'goopy',
      npcMood: 'Idle',
      text: "...Yeah. Big guy swung kinda slow.",
      next: 'pip_explain',
    },
    pip_explain: {
      id: 'pip_explain',
      speaker: 'pip',
      npcMood: 'Nervous',
      text: "Those Goops beamed aboard out of nowhere and locked down the whole ship! I was just fixing the espresso—uh, I mean reactor—when they grabbed me.",
      choices: [
        {
          id: 'chill_passing_through',
          label: "Just passing through. Needed to stretch anyway.",
          next: 'pip_laugh',
          effects: [{ setFlag: 'pip_tone', value: 'chill' }],
        },
        {
          id: 'hero_take_ship_back',
          label: "Don't sweat it. I'll clear the rest of the ship.",
          next: 'pip_hyped',
          effects: [{ setFlag: 'pip_tone', value: 'heroic' }],
        },
      ],
    },
    pip_laugh: {
      id: 'pip_laugh',
      speaker: 'pip',
      npcMood: 'Talk',
      text: "Haha, seriously? You've got the chillest vibe in the galaxy. I wish I had half your calm.",
      next: 'pip_warn',
    },
    pip_hyped: {
      id: 'pip_hyped',
      speaker: 'pip',
      npcMood: 'Wave',
      text: "That's what I like to hear! Somebody finally giving those Goops a taste of their own medicine.",
      next: 'pip_warn',
    },
    pip_warn: {
      id: 'pip_warn',
      speaker: 'pip',
      npcMood: 'Talk',
      text: "Heads up—the Armory and Airlock Command are right past that north door. The fast lime ones love to ambush from the sides.",
      choices: [
        {
          id: 'ask_whats_outside',
          label: "What's past the airlock?",
          next: 'pip_airlock_hint',
        },
        {
          id: 'ask_stay_safe',
          label: "Stay put here. I've got this.",
          next: 'pip_stay_put',
        },
      ],
    },
    pip_airlock_hint: {
      id: 'pip_airlock_hint',
      speaker: 'pip',
      npcMood: 'Nervous',
      text: "The outer hull deck! Zero-G dropoff all the way around—don't get knocked over the rail, okay? Good luck out there, Goopy!",
      effects: [{ setFlag: 'pip_rescued', value: true }],
      next: null,
    },
    pip_stay_put: {
      id: 'pip_stay_put',
      speaker: 'pip',
      npcMood: 'Wave',
      text: "Copy that! I'll patch up the engine bay from here and cheer you on. Go get 'em, Goopy!",
      effects: [{ setFlag: 'pip_rescued', value: true }],
      next: null,
    },
  },
};

export const ENGINE_BAY_CAPTIVE_REPEAT_SCENE: DialogueScene = {
  id: 'engine_bay_captive_repeat',
  title: 'Pip Check-In (Placeholder)',
  placeholder: true,
  startNodeId: 'pip_cheer',
  nodes: {
    pip_cheer: {
      id: 'pip_cheer',
      speaker: 'pip',
      npcMood: 'Wave',
      text: "North door's wide open! Watch out for those speedy lime Goops in the Armory—you've got this, Goopy!",
      next: null,
    },
  },
};
