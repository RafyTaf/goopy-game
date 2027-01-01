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
}

export type NpcAnimMood = 'Idle' | 'Talk' | 'Wave' | 'Nervous';

export interface DialogueChoice {
  id: string;
  label: string;
  next: string | null;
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
  text: string;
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
