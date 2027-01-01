import type { DialogueCondition, DialogueEffect, FlagValue } from './types';

export interface RecordedChoice {
  sceneId: string;
  nodeId: string;
  choiceId: string;
  label: string;
  major: boolean;
  timestamp: number;
}

export interface StorySnapshot {
  version: 1;
  flags: Record<string, FlagValue>;
  choices: Record<string, RecordedChoice>;
  completedDialogues: string[];
}

const STORAGE_KEY = 'goopy_story_state_v1';

export class StoryState {
  private flags: Record<string, FlagValue> = {};
  private choices: Record<string, RecordedChoice> = {};
  private completed = new Set<string>();

  constructor() {
    this.load();
  }

  public load(): void {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<StorySnapshot>;
      if (parsed && typeof parsed === 'object') {
        if (parsed.flags && typeof parsed.flags === 'object') {
          this.flags = { ...parsed.flags };
        }
        if (parsed.choices && typeof parsed.choices === 'object') {
          this.choices = { ...parsed.choices };
        }
        if (Array.isArray(parsed.completedDialogues)) {
          this.completed = new Set(parsed.completedDialogues.filter((s) => typeof s === 'string'));
        }
      }
    } catch {
      // localStorage unavailable or corrupted — start clean
    }
  }

  public save(): void {
    try {
      const data: StorySnapshot = this.snapshot();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore quota / private-mode storage errors
    }
  }

  public snapshot(): StorySnapshot {
    return {
      version: 1,
      flags: { ...this.flags },
      choices: { ...this.choices },
      completedDialogues: Array.from(this.completed),
    };
  }

  public reset(): void {
    this.flags = {};
    this.choices = {};
    this.completed.clear();
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  public getFlag(key: string): FlagValue | undefined {
    return this.flags[key];
  }

  public hasFlag(key: string): boolean {
    return Boolean(this.flags[key]);
  }

  public setFlag(key: string, value: FlagValue = true): void {
    this.flags[key] = value;
    this.save();
  }

  public evaluateCondition(cond?: DialogueCondition): boolean {
    if (!cond) return true;
    const actual = this.flags[cond.flag];
    const match = cond.equals !== undefined ? actual === cond.equals : Boolean(actual);
    return cond.not ? !match : match;
  }

  public applyEffects(effects?: DialogueEffect[]): void {
    if (!effects || effects.length === 0) return;
    for (const fx of effects) {
      this.flags[fx.setFlag] = fx.value !== undefined ? fx.value : true;
    }
    this.save();
  }

  public recordChoice(entry: Omit<RecordedChoice, 'timestamp'>): void {
    const key = `${entry.sceneId}:${entry.nodeId}`;
    this.choices[key] = { ...entry, timestamp: Date.now() };
    this.save();
  }

  public getChoice(sceneId: string, nodeId: string): RecordedChoice | undefined {
    return this.choices[`${sceneId}:${nodeId}`];
  }

  public markDialogueComplete(sceneId: string): void {
    this.completed.add(sceneId);
    this.save();
  }

  public hasCompletedDialogue(sceneId: string): boolean {
    return this.completed.has(sceneId);
  }
}

export const storyState = new StoryState();
