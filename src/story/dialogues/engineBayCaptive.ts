import type { DialogueScene, DialogueSpeaker } from '../types';

export const SPEAKERS: Record<string, DialogueSpeaker> = {
  pip: {
    id: 'pip',
    name: 'Pip',
    role: 'Station Engineer',
    portrait: 'portraits/npc_captive.png',
    accentColor: '#38bdf8',
    blipHz: 520,
  },
  goopy: {
    id: 'goopy',
    name: 'Goopy',
    role: 'Space Brawler',
    portrait: 'portraits/goopy.png',
    accentColor: '#ef4444',
    blipHz: 330,
    nonVerbal: true,
  },
};

/**
 * PLACEHOLDER SCENE — Engine Bay Captive (Pip)
 * Demonstrates:
 *  - Non-verbal, expression-driven Goopy (short intent choices -> emote + vocal slot)
 *  - Jerk / sarcastic vs helpful / kind options + occasional "bye / leave" exit
 *  - Recorded British Pip voice on his opening line (voiceLineId: 'pip_dlg_1')
 *  - Varied Pip animations reacting to Goopy's tone
 */
export const ENGINE_BAY_CAPTIVE_SCENE: DialogueScene = {
  id: 'engine_bay_captive',
  title: 'Engine Bay Rescue (Placeholder)',
  placeholder: true,
  startNodeId: 'pip_intro',
  nodes: {
    pip_intro: {
      id: 'pip_intro',
      speaker: 'pip',
      npcMood: 'Talk_Gesture',
      voiceLineId: 'pip_dlg_1',
      text: "Oh, bloody hell—thank the stars! Those Goops jumped me by the reactor core and worked me over real bad. Wait... you're the red bloke who just flattened 'em all?!",
      choices: [
        {
          id: 'help_check',
          label: 'Offer a hand & check his bruises',
          tone: 'helpful',
          effects: [{ setFlag: 'pip_tone', value: 'helpful' }],
          next: 'goopy_helpful_react',
        },
        {
          id: 'jerk_scoff',
          label: 'Roll eyes & scoff at his busted face',
          tone: 'jerk',
          effects: [{ setFlag: 'pip_tone', value: 'jerk' }],
          next: 'goopy_jerk_react',
        },
        {
          id: 'bye_walk_off',
          label: 'Wave bye & head for the door',
          tone: 'bye',
          effects: [
            { setFlag: 'pip_rescued', value: true },
            { setFlag: 'pip_left_early', value: true },
          ],
          next: 'goopy_bye_react',
        },
      ],
    },

    goopy_helpful_react: {
      id: 'goopy_helpful_react',
      speaker: 'goopy',
      npcMood: 'Listen_React',
      emote: 'CHILL & HELPFUL',
      goopyVocal: 'goopy_vocal_chirp',
      text: '*gives a gentle nod and a warm affirmative chirp*',
      next: 'pip_react_helpful',
    },

    goopy_jerk_react: {
      id: 'goopy_jerk_react',
      speaker: 'goopy',
      npcMood: 'Listen_React',
      emote: 'ANNOYED',
      goopyVocal: 'goopy_vocal_grunt',
      text: '*grunts dismissively and shakes his head*',
      next: 'pip_react_jerk',
    },

    goopy_bye_react: {
      id: 'goopy_bye_react',
      speaker: 'goopy',
      npcMood: 'Listen_React',
      emote: 'OUTTA HERE',
      goopyVocal: 'goopy_vocal_sigh',
      text: '*gives a lazy two-finger salute and turns toward the exit*',
      next: 'pip_react_bye',
    },

    pip_react_helpful: {
      id: 'pip_react_helpful',
      speaker: 'pip',
      npcMood: 'Idle_Sigh',
      text: "Cheers, mate—ugh, my ribs are screaming, though I'll live. Honestly didn't think anyone was coming down here for me.",
      next: 'pip_warn',
    },

    pip_react_jerk: {
      id: 'pip_react_jerk',
      speaker: 'pip',
      npcMood: 'Idle_HoldSide',
      text: "Oi—harsh! Look, I'm an engineer, not a brawler, alright? You try taking a Titan's elbow to the jaw and looking pretty.",
      next: 'pip_warn',
    },

    pip_react_bye: {
      id: 'pip_react_bye',
      speaker: 'pip',
      npcMood: 'Nervous',
      text: "W-wait, already? Fair enough, strong silent type! Just—watch the Armory up north, those lime ones are vicious!",
      next: null,
    },

    pip_warn: {
      id: 'pip_warn',
      speaker: 'pip',
      npcMood: 'Talk',
      text: "Listen—the Armory and Airlock Command are right past that north door. Past the airlock is the outer hull deck. Zero-G dropoff all the way around, so don't get punted into space.",
      choices: [
        {
          id: 'helpful_thumbsup',
          label: 'Reassure him & tap knuckles',
          tone: 'helpful',
          effects: [{ setFlag: 'pip_rescued', value: true }, { setFlag: 'pip_buddy', value: true }],
          next: 'goopy_knuckles',
        },
        {
          id: 'jerk_shrug',
          label: 'Smirk & flick his cracked antenna',
          tone: 'jerk',
          effects: [{ setFlag: 'pip_rescued', value: true }, { setFlag: 'pip_annoyed', value: true }],
          next: 'goopy_flick',
        },
      ],
    },

    goopy_knuckles: {
      id: 'goopy_knuckles',
      speaker: 'goopy',
      npcMood: 'Listen_React',
      emote: 'CONFIDENT',
      goopyVocal: 'goopy_vocal_laugh',
      text: '*lets out a cheeky little laugh and bumps his fist*',
      next: 'pip_sendoff_kind',
    },

    goopy_flick: {
      id: 'goopy_flick',
      speaker: 'goopy',
      npcMood: 'Listen_React',
      emote: 'CHEEKY JERK',
      goopyVocal: 'goopy_vocal_hm',
      text: '*tilts head with a smug "hm?" and flicks the crooked antenna*',
      next: 'pip_sendoff_jerk',
    },

    pip_sendoff_kind: {
      id: 'pip_sendoff_kind',
      speaker: 'pip',
      npcMood: 'Wave',
      text: "Haha, alright—I'll patch myself up here and keep the bay doors clear for you. Go wreck 'em, Goopy!",
      next: null,
    },

    pip_sendoff_jerk: {
      id: 'pip_sendoff_jerk',
      speaker: 'pip',
      npcMood: 'Idle_RubWrists',
      text: "Ow! Hey, that headset was expensive! ...Still, thanks for saving my neck, you absolute menace. Go clear that airlock.",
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
      text: "North door's wide open! Watch those speedy lime Goops in the Armory—and don't get knocked off the outer hull!",
      choices: [
        {
          id: 'repeat_nod',
          label: 'Give a sleepy thumbs-up',
          tone: 'helpful',
          next: 'goopy_repeat_nod',
        },
        {
          id: 'repeat_bye',
          label: 'Brush him off & walk away',
          tone: 'bye',
          next: null,
        },
      ],
    },
    goopy_repeat_nod: {
      id: 'goopy_repeat_nod',
      speaker: 'goopy',
      npcMood: 'Wave',
      emote: 'CHILL',
      goopyVocal: 'goopy_vocal_chirp',
      text: '*sleepy chirp and a half-lidded nod*',
      next: null,
    },
  },
};
