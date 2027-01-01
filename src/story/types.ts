export type FlagValue = boolean | string | number;

export interface DialogueCondition {
  flag: string;
  /** If omitted, checks truthiness of the flag. */
  equals?: FlagValue;
  /** Invert the condition result. */
  not?: boolean;
}

export interface DialogueEffect {
  setFlag: string;
  /** Defaults to true if omitted. */
  value?: FlagValue;
}

export interface DialogueSpeaker {
  id: string;
  name: string;
  role?: string;
  /** Relative to Vite BASE_URL, e.g. 'portraits/goopy.png' */
  portrait: string;
  accentColor: string;
  /** Base frequency (Hz) for the synthesized typewriter blip. */
  blipHz: number;
  /** True for silent/non-verbal protagonists like Goopy (no typewriter speech blips). */
  nonVerbal?: boolean;
}

export type NpcAnimMood =
  | 'Idle'
  | 'Talk'
  | 'Talk_Gesture'
  | 'Listen_React'
  | 'Wave'
  | 'Nervous'
  | 'Idle_LookAround'
  | 'Idle_RubWrists'
  | 'Idle_ShiftWeight'
  | 'Idle_HoldSide'
  | 'Idle_Sigh';

export type GoopyVocalSlot =
  | 'goopy_vocal_hm'
  | 'goopy_vocal_chirp'
  | 'goopy_vocal_grunt'
  | 'goopy_vocal_laugh'
  | 'goopy_vocal_sigh';

export type ChoiceTone = 'helpful' | 'jerk' | 'bye' | 'neutral';

export interface DialogueChoice {
  id: string;
  /** For Goopy, keep labels as short intents or minimal words (Zelda / GTA Online style). */
  label: string;
  next: string | null;
  /** Optional tone hint used for subtle UI styling and narrative consistency. */
  tone?: ChoiceTone;
  /** Major chapter-level decisions get a distinct gold presentation + toast + persistent record. */
  major?: boolean;
  /** Optional short subtitle shown on major choices, e.g. "CHAPTER DECISION". */
  majorTag?: string;
  condition?: DialogueCondition;
  effects?: DialogueEffect[];
}

export interface DialogueNode {
  id: string;
  speaker: string;
  /** Spoken text for NPCs, or action/emote text like "*annoyed grunt*" for Goopy. */
  text: string;
  /** Optional expression badge shown on non-verbal emote nodes (e.g. "ANNOYED", "CHILL"). */
  emote?: string;
  /** Optional key in public/sfx/voice_manifest.json -> lines[].id */
  voiceLineId?: string;
  /** Optional Goopy vocal SFX slot (silent fallback if MP3 not yet installed). */
  goopyVocal?: GoopyVocalSlot;
  npcMood?: NpcAnimMood;
  next?: string | null;
  choices?: DialogueChoice[];
  condition?: DialogueCondition;
  effects?: DialogueEffect[];
}

export interface DialogueScene {
  id: string;
  title: string;
  /** Marks placeholder writer drafts that Raphael will later rewrite. */
  placeholder?: boolean;
  startNodeId: string;
  nodes: Record<string, DialogueNode>;
}
