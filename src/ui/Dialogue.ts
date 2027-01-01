import type { DialogueChoice, DialogueNode, DialogueScene, DialogueSpeaker, NpcAnimMood } from '../story/types';
import { storyState } from '../story/StoryState';
import type { VoiceBarks } from '../npc/VoiceBarks';

export interface DialogueUIHooks {
  onPlayUiTap?: () => void;
  onGoopyVocal?: (slot: string) => void;
  onNpcMood?: (mood: NpcAnimMood) => void;
  onClose?: () => void;
  voiceBarks?: VoiceBarks;
}

export class DialogueUI {
  private rootEl: HTMLDivElement;
  private boxEl: HTMLDivElement;
  private portraitEl: HTMLImageElement;
  private nameEl: HTMLSpanElement;
  private roleEl: HTMLSpanElement;
  private emoteEl: HTMLSpanElement;
  private textEl: HTMLDivElement;
  private choicesEl: HTMLDivElement;
  private continueEl: HTMLDivElement;
  private toastEl: HTMLDivElement;

  // Interact prompt + intro pan letterbox/skip
  private promptEl: HTMLButtonElement;
  private panOverlayEl: HTMLDivElement;
  private panSkipBtn: HTMLButtonElement;

  private active = false;
  private scene: DialogueScene | null = null;
  private speakers: Record<string, DialogueSpeaker> = {};
  private currentNode: DialogueNode | null = null;
  private fullText = '';
  private shownChars = 0;
  private charAccum = 0;
  private blipCooldown = 0;
  private choicesShown = false;
  private majorPauseTimer = 0;
  private pendingNextAfterMajor: string | null = null;
  private currentNodeVoiced = false;
  private currentNodeNonVerbal = false;

  private hooks: DialogueUIHooks;
  private audioCtx: AudioContext | null = null;
  private onInteractClick: (() => void) | null = null;
  private onPanSkipClick: (() => void) | null = null;

  constructor(hooks: DialogueUIHooks = {}) {
    this.hooks = hooks;
    this.injectStyles();

    // Main dialogue container
    this.rootEl = document.createElement('div');
    this.rootEl.id = 'goopy-dialogue-root';
    this.rootEl.className = 'gd-root gd-hidden';
    this.rootEl.innerHTML = `
      <div class="gd-box" id="gd-box">
        <div class="gd-portrait-wrap">
          <img class="gd-portrait" id="gd-portrait" alt="Speaker portrait" />
        </div>
        <div class="gd-content">
          <div class="gd-header">
            <span class="gd-name" id="gd-name"></span>
            <span class="gd-role" id="gd-role"></span>
            <span class="gd-emote gd-hidden" id="gd-emote"></span>
          </div>
          <div class="gd-text" id="gd-text"></div>
          <div class="gd-choices" id="gd-choices"></div>
          <div class="gd-continue" id="gd-continue">TAP OR PRESS E ▸</div>
        </div>
      </div>
    `;
    document.body.appendChild(this.rootEl);

    this.boxEl = this.rootEl.querySelector('#gd-box')!;
    this.portraitEl = this.rootEl.querySelector('#gd-portrait')!;
    this.nameEl = this.rootEl.querySelector('#gd-name')!;
    this.roleEl = this.rootEl.querySelector('#gd-role')!;
    this.emoteEl = this.rootEl.querySelector('#gd-emote')!;
    this.textEl = this.rootEl.querySelector('#gd-text')!;
    this.choicesEl = this.rootEl.querySelector('#gd-choices')!;
    this.continueEl = this.rootEl.querySelector('#gd-continue')!;

    // Major-choice memory toast
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'gd-toast gd-hidden';
    this.toastEl.innerHTML = `<span class="gd-toast-star">★</span> <span class="gd-toast-msg">This will be remembered.</span>`;
    document.body.appendChild(this.toastEl);

    // Interact prompt button (works on desktop click, E key, and mobile touch)
    this.promptEl = document.createElement('button');
    this.promptEl.id = 'goopy-interact-prompt';
    this.promptEl.type = 'button';
    this.promptEl.className = 'gd-prompt gd-hidden';
    this.promptEl.innerHTML = `<span class="gd-prompt-key">E</span><span class="gd-prompt-label">TALK TO PIP</span>`;
    document.body.appendChild(this.promptEl);
    this.promptEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onInteractClick?.();
    });

    // Intro pan letterbox & skip pill
    this.panOverlayEl = document.createElement('div');
    this.panOverlayEl.id = 'goopy-pan-overlay';
    this.panOverlayEl.className = 'gd-pan gd-hidden';
    this.panOverlayEl.innerHTML = `
      <div class="gd-pan-bar gd-pan-top"></div>
      <div class="gd-pan-bar gd-pan-bot">
        <div class="gd-pan-caption">ENGINE BAY · CAPTIVE CREW MEMBER</div>
        <button type="button" class="gd-pan-skip" id="gd-pan-skip">SKIP ▸</button>
      </div>
    `;
    document.body.appendChild(this.panOverlayEl);
    this.panSkipBtn = this.panOverlayEl.querySelector('#gd-pan-skip')!;
    this.panSkipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onPanSkipClick?.();
    });

    // Clicking anywhere on the dialogue box advances / completes typewriter
    this.boxEl.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.gd-choice-btn')) return;
      e.stopPropagation();
      this.handleAdvance();
    });
  }

  public setInteractHandler(fn: () => void): void {
    this.onInteractClick = fn;
  }

  public setPanSkipHandler(fn: () => void): void {
    this.onPanSkipClick = fn;
  }

  public setInteractPromptVisible(visible: boolean, isTouch: boolean, label = 'TALK TO PIP'): void {
    if (!visible || this.active) {
      this.promptEl.classList.add('gd-hidden');
      return;
    }
    this.promptEl.classList.remove('gd-hidden');
    this.promptEl.classList.toggle('gd-prompt-touch', isTouch);
    const keySpan = this.promptEl.querySelector('.gd-prompt-key') as HTMLSpanElement;
    const lblSpan = this.promptEl.querySelector('.gd-prompt-label') as HTMLSpanElement;
    keySpan.textContent = isTouch ? '💬' : 'E';
    lblSpan.textContent = label;
  }

  public setPanOverlayVisible(visible: boolean): void {
    this.panOverlayEl.classList.toggle('gd-hidden', !visible);
  }

  public isActive(): boolean {
    return this.active;
  }

  public open(scene: DialogueScene, speakers: Record<string, DialogueSpeaker>): void {
    this.scene = scene;
    this.speakers = speakers;
    this.active = true;
    this.majorPauseTimer = 0;
    this.pendingNextAfterMajor = null;
    this.promptEl.classList.add('gd-hidden');
    this.rootEl.classList.remove('gd-hidden');
    this.hooks.voiceBarks?.hideSubtitle();
    this.hooks.onPlayUiTap?.();
    this.goToNode(scene.startNodeId);
  }

  public close(): void {
    if (!this.active) return;
    this.hooks.voiceBarks?.stopActiveVoice();
    if (this.scene) {
      storyState.markDialogueComplete(this.scene.id);
    }
    this.active = false;
    this.scene = null;
    this.currentNode = null;
    this.rootEl.classList.add('gd-hidden');
    this.hooks.onClose?.();
  }

  public handleKeyDown(code: string): boolean {
    if (!this.active) return false;
    if (this.majorPauseTimer > 0) return true;

    if (code === 'Space' || code === 'Enter' || code === 'KeyE') {
      this.handleAdvance();
      return true;
    }
    if (this.choicesShown && this.currentNode?.choices) {
      const idx = code === 'Digit1' ? 0 : code === 'Digit2' ? 1 : code === 'Digit3' ? 2 : -1;
      if (idx >= 0) {
        const visibleChoices = this.getVisibleChoices(this.currentNode);
        if (visibleChoices[idx]) {
          this.selectChoice(visibleChoices[idx]);
          return true;
        }
      }
    }
    return true;
  }

  public handleAdvance(): void {
    if (!this.active || !this.currentNode || this.majorPauseTimer > 0) return;

    // 1. If still typing, finish line immediately
    if (this.shownChars < this.fullText.length) {
      this.shownChars = this.fullText.length;
      this.textEl.textContent = this.fullText;
      this.onLineComplete();
      return;
    }

    // 2. If choices are visible, wait for player to pick one
    if (this.choicesShown) return;

    // 3. Otherwise advance to next node or close
    this.hooks.voiceBarks?.stopActiveVoice();
    this.hooks.onPlayUiTap?.();
    const nextId = this.currentNode.next ?? null;
    if (nextId) {
      this.goToNode(nextId);
    } else {
      this.close();
    }
  }

  public update(dt: number): void {
    if (!this.active) return;

    if (this.majorPauseTimer > 0) {
      this.majorPauseTimer -= dt;
      if (this.majorPauseTimer <= 0) {
        const nextId = this.pendingNextAfterMajor;
        this.pendingNextAfterMajor = null;
        if (nextId) this.goToNode(nextId);
        else this.close();
      }
      return;
    }

    if (this.shownChars < this.fullText.length) {
      const speed = this.currentNodeNonVerbal ? 68 : 44;
      this.charAccum += dt * speed;
      this.blipCooldown -= dt;
      const toAdd = Math.floor(this.charAccum);
      if (toAdd > 0) {
        this.charAccum -= toAdd;
        const prev = this.shownChars;
        this.shownChars = Math.min(this.fullText.length, this.shownChars + toAdd);
        this.textEl.textContent = this.fullText.slice(0, this.shownChars);

        const ch = this.fullText[this.shownChars - 1] ?? '';
        // Skip synthetic blips when a real voice MP3 is playing OR on non-verbal Goopy emote nodes
        if (
          !this.currentNodeVoiced &&
          !this.currentNodeNonVerbal &&
          this.shownChars > prev &&
          /[a-zA-Z0-9]/.test(ch) &&
          this.blipCooldown <= 0
        ) {
          this.playBlip();
          this.blipCooldown = 0.055;
        }
        if (this.shownChars >= this.fullText.length) {
          this.onLineComplete();
        }
      }
    }
  }

  private goToNode(nodeId: string): void {
    if (!this.scene) return;
    const node = this.scene.nodes[nodeId];
    if (!node) {
      this.close();
      return;
    }

    this.hooks.voiceBarks?.stopActiveVoice();
    this.currentNode = node;
    storyState.applyEffects(node.effects);

    const spk = this.speakers[node.speaker] ?? {
      id: node.speaker,
      name: node.speaker.toUpperCase(),
      portrait: 'portraits/npc_captive.png',
      accentColor: '#38bdf8',
      blipHz: 420,
    };

    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
    this.portraitEl.src = `${base}${spk.portrait}`;
    this.nameEl.textContent = spk.name;
    this.nameEl.style.color = spk.accentColor;
    this.roleEl.textContent = spk.role ?? '';
    this.boxEl.style.setProperty('--gd-accent', spk.accentColor);

    this.currentNodeNonVerbal = Boolean(spk.nonVerbal || node.emote);
    this.textEl.classList.toggle('gd-text-emote', this.currentNodeNonVerbal);

    if (node.emote) {
      this.emoteEl.textContent = node.emote;
      this.emoteEl.classList.remove('gd-hidden');
    } else {
      this.emoteEl.classList.add('gd-hidden');
    }

    const visibleChoices = this.getVisibleChoices(node);
    const hasMajor = visibleChoices.some((c) => c.major);
    this.boxEl.classList.toggle('gd-major-frame', hasMajor);

    // Play recorded voice line if present in manifest
    this.currentNodeVoiced = false;
    if (node.voiceLineId && this.hooks.voiceBarks) {
      // Pip's first line is voiced; don't depend on the manifest fetch having finished.
      if (node.voiceLineId === 'pip_dlg_1' || this.hooks.voiceBarks.getLine(node.voiceLineId)?.audioFile) {
        this.currentNodeVoiced = true;
        this.hooks.voiceBarks.playLine(node.voiceLineId, { showSubtitle: false, volume: 0.95 });
      }
    }

    // Trigger Goopy vocal slot (silent fallback if not installed)
    if (node.goopyVocal && this.hooks.voiceBarks) {
      this.hooks.voiceBarks.playGoopyVocal(node.goopyVocal);
    }

    this.fullText = node.text;
    this.shownChars = 0;
    this.charAccum = 0;
    this.choicesShown = false;
    this.textEl.textContent = '';
    this.choicesEl.innerHTML = '';
    this.choicesEl.classList.add('gd-hidden');
    this.continueEl.classList.add('gd-hidden');

    if (node.npcMood) {
      this.hooks.onNpcMood?.(node.npcMood);
    } else if (spk.nonVerbal) {
      // Pip listens & reacts attentively whenever Goopy emotes!
      this.hooks.onNpcMood?.('Listen_React');
    }
    // Nodes with an explicit goopyVocal are played by the voice-bark system.
    const explicit = (node as DialogueNode & { goopyVocal?: string }).goopyVocal;
    if (node.speaker === 'goopy' && !explicit && !this.goopyChoiceVocal) {
      this.hooks.onGoopyVocal?.(DialogueUI.goopyVocalForText(node.text));
    }
    this.goopyChoiceVocal = false;
  }

  private goopyChoiceVocal = false;

  private static goopyVocalForText(text: string): string {
    const t = text.toLowerCase();
    if (/\b(bye|goodbye|walk away)\b/.test(t)) return 'goopy_vocal_sigh';
    if (/\b(whoa|what\?!)\b/.test(t)) return 'goopy_vocal_gasp';
    if (t.includes('?')) return 'goopy_vocal_hm';
    if (/\b(clear|take|fight|got this|let's go)\b/.test(t)) return 'goopy_vocal_hup';
    if (/\b(haha|laugh)\b/.test(t)) return 'goopy_vocal_laugh';
    if (/\b(no|not|whatever|scoff)\b/.test(t)) return 'goopy_vocal_grunt';
    return 'goopy_vocal_chirp';
  }

  private getVisibleChoices(node: DialogueNode): DialogueChoice[] {
    if (!node.choices) return [];
    return node.choices.filter((c) => storyState.evaluateCondition(c.condition));
  }

  private onLineComplete(): void {
    if (!this.currentNode) return;
    const visibleChoices = this.getVisibleChoices(this.currentNode);
    if (visibleChoices.length > 0) {
      this.choicesShown = true;
      this.choicesEl.innerHTML = '';
      this.choicesEl.classList.remove('gd-hidden');
      this.continueEl.classList.add('gd-hidden');

      visibleChoices.forEach((choice, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const toneClass = choice.tone ? ` gd-tone-${choice.tone}` : '';
        btn.className = (choice.major ? 'gd-choice-btn gd-choice-major' : 'gd-choice-btn') + toneClass;
        btn.dataset.choiceId = choice.id;
        const badge = choice.major
          ? `<span class="gd-choice-major-tag">★ ${choice.majorTag || 'MAJOR DECISION'}</span>`
          : `<span class="gd-choice-num">${i + 1}</span>`;
        btn.innerHTML = `${badge}<span class="gd-choice-label">${choice.label}</span>`;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.selectChoice(choice);
        });
        this.choicesEl.appendChild(btn);
      });
    } else {
      this.continueEl.classList.remove('gd-hidden');
    }
  }

  private selectChoice(choice: DialogueChoice): void {
    if (!this.scene || !this.currentNode) return;
    this.hooks.onPlayUiTap?.();
    this.hooks.onNpcMood?.('Listen_React');
    storyState.applyEffects(choice.effects);
    storyState.recordChoice({
      sceneId: this.scene.id,
      nodeId: this.currentNode.id,
      choiceId: choice.id,
      label: choice.label,
      major: Boolean(choice.major),
    });

    const nextNode = choice.next ? this.scene.nodes[choice.next] as (DialogueNode & { goopyVocal?: string }) | undefined : undefined;
    this.goopyChoiceVocal = false;
    if (!nextNode?.goopyVocal) {
      const t = (choice as DialogueChoice & { tone?: string }).tone;
      const slot = t === 'helpful' ? 'chirp' : t === 'jerk' ? 'grunt' : t === 'bye' ? 'sigh' : DialogueUI.goopyVocalForText(choice.label);
      this.hooks.onGoopyVocal?.('goopy_vocal_' + slot.replace('goopy_vocal_', ''));
      this.goopyChoiceVocal = Boolean(choice.next);
    }

    if (choice.major) {
      this.showMajorToast();
      this.choicesEl.classList.add('gd-hidden');
      this.majorPauseTimer = 0.7;
      this.pendingNextAfterMajor = choice.next;
      return;
    }

    if (choice.next) {
      this.goToNode(choice.next);
    } else {
      this.close();
    }
  }

  private showMajorToast(): void {
    this.toastEl.classList.remove('gd-hidden');
    this.toastEl.classList.add('gd-toast-show');
    window.setTimeout(() => {
      this.toastEl.classList.remove('gd-toast-show');
      this.toastEl.classList.add('gd-hidden');
    }, 3200);
  }

  private playBlip(): void {
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!this.audioCtx) this.audioCtx = new AC();
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      const spk = this.currentNode ? this.speakers[this.currentNode.speaker] : undefined;
      const baseHz = spk?.blipHz ?? 420;
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseHz * (0.94 + Math.random() * 0.12), now);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.045);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    } catch {
      // Audio unavailable in headless / locked contexts
    }
  }

  private injectStyles(): void {
    if (document.getElementById('goopy-dialogue-styles')) return;
    const style = document.createElement('style');
    style.id = 'goopy-dialogue-styles';
    style.textContent = `
      .gd-hidden { display: none !important; }

      .gd-root {
        position: fixed;
        inset: 0;
        pointer-events: none;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        padding: 0 16px max(12px, env(safe-area-inset-bottom, 12px));
        z-index: 65;
        font-family: var(--font-ui, 'Inter', -apple-system, BlinkMacSystemFont, sans-serif);
      }

      .gd-box {
        --gd-accent: #38bdf8;
        pointer-events: auto;
        width: min(780px, 95vw);
        background: linear-gradient(165deg, rgba(15, 14, 34, 0.94), rgba(9, 9, 22, 0.97));
        border: 2.5px solid #090915;
        box-shadow: 0 0 0 2px var(--gd-accent), 0 12px 32px rgba(0, 0, 0, 0.65);
        border-radius: 16px;
        padding: 12px 16px;
        display: flex;
        gap: 14px;
        align-items: flex-start;
        color: #f8fafc;
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
      }

      .gd-box.gd-major-frame {
        box-shadow: 0 0 0 3px #facc15, 0 0 28px rgba(250, 204, 21, 0.35), 0 14px 36px rgba(0, 0, 0, 0.72);
      }

      .gd-portrait-wrap {
        flex: 0 0 84px;
        width: 84px;
        height: 84px;
        border-radius: 12px;
        overflow: hidden;
        border: 2.5px solid var(--gd-accent);
        background: #14102b;
        box-shadow: inset 0 0 12px rgba(0, 0, 0, 0.5);
      }

      .gd-portrait {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .gd-content {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 5px;
      }

      .gd-header {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
      }

      .gd-name {
        font-weight: 800;
        font-size: 15px;
        letter-spacing: 0.05em;
        text-transform: uppercase;
      }

      .gd-role {
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.08em;
        color: rgba(203, 213, 225, 0.68);
        text-transform: uppercase;
      }

      .gd-emote {
        font-size: 10.5px;
        font-weight: 800;
        letter-spacing: 0.08em;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(239, 68, 68, 0.2);
        border: 1px solid rgba(248, 113, 113, 0.55);
        color: #fca5a5;
        text-transform: uppercase;
      }

      .gd-text {
        font-size: 15.5px;
        line-height: 1.38;
        color: #f1f5f9;
        min-height: 38px;
        font-weight: 500;
      }

      .gd-text.gd-text-emote {
        font-style: italic;
        color: #cbd5e1;
      }

      .gd-choices {
        display: flex;
        flex-wrap: wrap;
        gap: 7px;
        margin-top: 4px;
      }

      .gd-choice-btn {
        display: flex;
        align-items: center;
        gap: 8px;
        flex: 1 1 210px;
        min-height: 38px;
        padding: 7px 12px;
        border-radius: 10px;
        border: 1.5px solid rgba(125, 211, 252, 0.42);
        background: rgba(26, 36, 72, 0.86);
        color: #f8fafc;
        font-family: inherit;
        font-size: 13.5px;
        font-weight: 600;
        text-align: left;
        cursor: pointer;
        transition: transform 0.08s ease, background 0.12s ease, border-color 0.12s ease;
      }

      .gd-choice-btn:hover, .gd-choice-btn:active {
        background: rgba(56, 189, 248, 0.24);
        border-color: #38bdf8;
        transform: translateY(-1px);
      }

      .gd-choice-btn.gd-tone-helpful {
        border-color: rgba(52, 211, 153, 0.5);
      }
      .gd-choice-btn.gd-tone-helpful:hover {
        background: rgba(16, 185, 129, 0.22);
        border-color: #34d399;
      }

      .gd-choice-btn.gd-tone-jerk {
        border-color: rgba(251, 113, 133, 0.52);
      }
      .gd-choice-btn.gd-tone-jerk:hover {
        background: rgba(244, 63, 94, 0.22);
        border-color: #fb7185;
      }

      .gd-choice-btn.gd-tone-bye {
        border-color: rgba(148, 163, 184, 0.42);
        background: rgba(30, 35, 54, 0.82);
        color: #cbd5e1;
      }

      .gd-choice-btn.gd-choice-major {
        border: 2px solid #facc15;
        background: linear-gradient(90deg, rgba(120, 53, 15, 0.72), rgba(30, 27, 75, 0.9));
      }

      .gd-choice-btn.gd-choice-major:hover, .gd-choice-btn.gd-choice-major:active {
        background: linear-gradient(90deg, rgba(180, 83, 9, 0.85), rgba(49, 46, 129, 0.95));
      }

      .gd-choice-num {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 22px;
        height: 22px;
        border-radius: 6px;
        background: rgba(56, 189, 248, 0.22);
        color: #7dd3fc;
        font-size: 12px;
        font-weight: 800;
        flex-shrink: 0;
      }

      .gd-choice-major-tag {
        display: inline-flex;
        align-items: center;
        padding: 3px 8px;
        border-radius: 6px;
        background: rgba(250, 204, 21, 0.22);
        color: #fde047;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.06em;
        flex-shrink: 0;
      }

      .gd-continue {
        align-self: flex-end;
        font-size: 11.5px;
        font-weight: 700;
        letter-spacing: 0.08em;
        color: #7dd3fc;
        animation: gdPulse 1.1s infinite ease-in-out;
      }

      @keyframes gdPulse {
        0%, 100% { opacity: 0.55; }
        50% { opacity: 1; }
      }

      .gd-prompt {
        position: fixed;
        bottom: max(62px, env(safe-area-inset-bottom, 62px));
        left: 50%;
        transform: translateX(-50%);
        z-index: 55;
        display: inline-flex;
        align-items: center;
        gap: 10px;
        padding: 9px 18px;
        min-height: 44px;
        border-radius: 999px;
        border: 2px solid #38bdf8;
        background: rgba(12, 14, 34, 0.92);
        color: #f8fafc;
        font-family: var(--font-ui, 'Inter', -apple-system, BlinkMacSystemFont, sans-serif);
        font-size: 13.5px;
        font-weight: 700;
        letter-spacing: 0.06em;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55), 0 0 18px rgba(56, 189, 248, 0.35);
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
      }

      .gd-prompt.gd-prompt-touch {
        left: auto;
        right: max(22px, env(safe-area-inset-right, 22px));
        bottom: 185px;
        transform: none;
        padding: 11px 18px;
        min-height: 50px;
        font-size: 14px;
      }

      .gd-prompt-key {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 24px;
        height: 24px;
        padding: 0 6px;
        border-radius: 6px;
        background: #38bdf8;
        color: #081020;
        font-weight: 800;
        font-size: 12.5px;
      }

      .gd-pan {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 58;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        font-family: var(--font-ui, 'Inter', -apple-system, BlinkMacSystemFont, sans-serif);
      }

      .gd-pan-bar {
        background: rgba(6, 5, 16, 0.88);
        height: 46px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 22px;
      }

      .gd-pan-caption {
        color: #e2e8f0;
        font-weight: 700;
        font-size: 12.5px;
        letter-spacing: 0.14em;
      }

      .gd-pan-skip {
        pointer-events: auto;
        padding: 6px 14px;
        border-radius: 999px;
        border: 1.5px solid rgba(148, 163, 184, 0.55);
        background: rgba(30, 41, 59, 0.85);
        color: #f8fafc;
        font-family: inherit;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.08em;
        cursor: pointer;
      }

      .gd-toast {
        position: fixed;
        top: 22px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 75;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 10px 18px;
        border-radius: 12px;
        border: 2px solid #facc15;
        background: rgba(15, 12, 32, 0.94);
        color: #fef08a;
        font-family: var(--font-ui, 'Inter', -apple-system, BlinkMacSystemFont, sans-serif);
        font-weight: 700;
        font-size: 14px;
        letter-spacing: 0.03em;
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.6);
      }

      /* Phone landscape (e.g. 844x390) ultra-compact polish so Goopy & Pip stay 100% visible above the box */
      @media (max-height: 460px) {
        .gd-root { padding: 0 10px 8px; }
        .gd-box { width: min(720px, 96vw); padding: 8px 12px; gap: 10px; border-radius: 12px; }
        .gd-portrait-wrap { flex: 0 0 60px; width: 60px; height: 60px; border-radius: 9px; }
        .gd-name { font-size: 13px; }
        .gd-role { font-size: 10px; }
        .gd-text { font-size: 13px; min-height: 24px; line-height: 1.28; }
        .gd-choices { gap: 5px; margin-top: 2px; }
        .gd-choice-btn { flex: 1 1 180px; min-height: 30px; padding: 5px 9px; font-size: 12px; border-radius: 8px; }
        .gd-choice-num { width: 18px; height: 18px; font-size: 11px; }
        .gd-pan-bar { height: 34px; }
        .gd-prompt.gd-prompt-touch { bottom: 130px; min-height: 42px; padding: 8px 15px; font-size: 13px; }
      }
    `;
    document.head.appendChild(style);
  }
}
