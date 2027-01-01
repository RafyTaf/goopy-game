import type { ActiveInteractState } from './InteractableSystem';
import type { AllyFighter } from './AllyAI';
import type { MysteryBoxState } from './MysteryBoxSystem';
import type { PointsPopup, WavesStats } from './types';

export class WavesHUD {
  private rootEl = document.getElementById('waves-hud')!;
  private roundBadgeEl = document.getElementById('waves-round-badge')!;
  private roundNumberEl = document.getElementById('waves-round-num')!;
  private roundTalliesEl = document.getElementById('waves-round-tallies')!;
  private roomNameEl = document.getElementById('waves-room-name')!;
  private pointsValueEl = document.getElementById('waves-points-val')!;
  private popupsContainerEl = document.getElementById('waves-points-popups')!;
  private interactBoxEl = document.getElementById('waves-interact-prompt')!;
  private interactTitleEl = document.getElementById('waves-interact-title')!;
  private interactSubEl = document.getElementById('waves-interact-sub')!;
  private interactFillEl = document.getElementById('waves-interact-fill')!;
  private touchInteractBtn = document.getElementById('btn-waves-interact')!;
  private boxBannerEl = document.getElementById('waves-box-banner')!;
  private boxIconEl = document.getElementById('waves-box-icon')!;
  private boxNameEl = document.getElementById('waves-box-name')!;
  private alliesListEl = document.getElementById('waves-allies-list')!;
  private gameoverOverlay = document.getElementById('waves-gameover-overlay')!;
  private goSurvivedEl = document.getElementById('waves-go-survived')!;
  private goKillsEl = document.getElementById('waves-go-kills')!;
  private goPointsEl = document.getElementById('waves-go-points')!;
  private goBestEl = document.getElementById('waves-go-best')!;

  private lastRoundShown = -1;
  private lastPointsShown = -1;
  private roundPulseTimer = 0;

  public getTouchInteractButton(): HTMLElement | null {
    return this.touchInteractBtn;
  }

  public setVisible(visible: boolean): void {
    this.rootEl.classList.toggle('hidden', !visible);
    if (!visible) {
      this.interactBoxEl.classList.add('hidden');
      this.touchInteractBtn.classList.add('hidden');
      this.boxBannerEl.classList.add('hidden');
      this.gameoverOverlay.classList.add('hidden');
    }
  }

  public showGameOver(stats: WavesStats): void {
    this.gameoverOverlay.classList.remove('hidden');
    this.goSurvivedEl.textContent = `You survived ${stats.round} ${stats.round === 1 ? 'round' : 'rounds'}`;
    this.goKillsEl.textContent = String(stats.kills);
    this.goPointsEl.textContent = String(stats.totalPointsEarned);
    this.goBestEl.textContent = String(stats.bestRound);
  }

  public hideGameOver(): void {
    this.gameoverOverlay.classList.add('hidden');
  }

  public triggerRoundTransition(round: number): void {
    this.roundPulseTimer = 2.2;
    this.roundBadgeEl.classList.remove('round-pulse');
    void this.roundBadgeEl.offsetWidth;
    this.roundBadgeEl.classList.add('round-pulse');
    this.renderRoundNumber(round);
  }

  public spawnPointsPopup(popup: PointsPopup): void {
    const el = document.createElement('div');
    const positive = popup.amount >= 0;
    el.className = 'waves-pts-popup ' + (positive ? 'gain' : 'spend');
    const sign = positive ? '+' : '';
    el.textContent = `${sign}${popup.amount}${popup.reason ? ' ' + popup.reason : ''}`;
    this.popupsContainerEl.appendChild(el);
    window.setTimeout(() => {
      el.remove();
    }, 950);
  }

  public update(
    dt: number,
    round: number,
    points: number,
    roomName: string,
    interact: ActiveInteractState | null,
    boxState: MysteryBoxState,
    allies: readonly AllyFighter[],
  ): void {
    if (this.roundPulseTimer > 0) {
      this.roundPulseTimer = Math.max(0, this.roundPulseTimer - dt);
      if (this.roundPulseTimer <= 0) {
        this.roundBadgeEl.classList.remove('round-pulse');
      }
    }

    if (round !== this.lastRoundShown) {
      this.renderRoundNumber(round);
    }

    if (points !== this.lastPointsShown) {
      this.lastPointsShown = points;
      this.pointsValueEl.textContent = String(points);
    }

    this.roomNameEl.textContent = roomName;

    // Interact prompt + contextual touch button
    if (interact) {
      this.interactBoxEl.classList.remove('hidden');
      this.touchInteractBtn.classList.remove('hidden');
      this.interactTitleEl.textContent = interact.prompt.title;
      const sub = interact.prompt.subtitle ?? '';
      this.interactSubEl.textContent = sub;
      this.interactSubEl.classList.toggle('hidden', sub.length === 0);
      this.interactBoxEl.classList.toggle('unaffordable', !interact.prompt.affordable);
      this.interactFillEl.style.width = `${Math.round(interact.progress * 100)}%`;
      this.touchInteractBtn.textContent = interact.interactable.kind === 'barricade' ? 'REBUILD' : 'BUY / USE';
    } else {
      this.interactBoxEl.classList.add('hidden');
      this.touchInteractBtn.classList.add('hidden');
    }

    // Mystery Box roulette banner
    const showBox = boxState.phase === 'rolling' || boxState.phase === 'presenting';
    this.boxBannerEl.classList.toggle('hidden', !showBox);
    if (showBox) {
      this.boxIconEl.textContent = boxState.displayedAlly.iconEmoji;
      this.boxNameEl.textContent =
        boxState.phase === 'presenting'
          ? `ALLY JOINED: ${boxState.displayedAlly.displayName}!`
          : `ROLLING: ${boxState.displayedAlly.displayName}`;
      this.boxNameEl.style.color = boxState.displayedAlly.accentHex;
    }

    // Active Allies chips
    if (allies.length === 0) {
      if (this.alliesListEl.childElementCount > 0) this.alliesListEl.innerHTML = '';
    } else {
      let html = '';
      for (const a of allies) {
        const pct = Math.max(0, Math.min(100, Math.round((a.hp / a.maxHp) * 100)));
        html += `<div class="waves-ally-chip" style="border-color:${a.def.accentHex}">
          <span class="ally-ico">${a.def.iconEmoji}</span>
          <div class="ally-info">
            <div class="ally-name">${a.def.displayName}</div>
            <div class="ally-hp-track"><div class="ally-hp-fill" style="width:${pct}%;background:${a.def.accentHex}"></div></div>
          </div>
        </div>`;
      }
      this.alliesListEl.innerHTML = html;
    }
  }

  private renderRoundNumber(round: number): void {
    this.lastRoundShown = round;
    if (round <= 5) {
      // Classic Zombies tally marks for rounds 1..5!
      this.roundNumberEl.classList.add('hidden');
      this.roundTalliesEl.classList.remove('hidden');
      let marks = '';
      for (let i = 0; i < round; i++) {
        marks += `<span class="tally-mark${i === 4 ? ' tally-slash' : ''}"></span>`;
      }
      this.roundTalliesEl.innerHTML = marks;
    } else {
      this.roundTalliesEl.classList.add('hidden');
      this.roundNumberEl.classList.remove('hidden');
      this.roundNumberEl.textContent = String(round);
    }
  }
}
