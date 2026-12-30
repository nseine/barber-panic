import './style.css';
import { sfx } from './audio/sfx';

// Polyfill CanvasRenderingContext2D.roundRect for older mobile Safari / embedded WebViews
if (
  typeof CanvasRenderingContext2D !== 'undefined' &&
  typeof CanvasRenderingContext2D.prototype.roundRect !== 'function'
) {
  CanvasRenderingContext2D.prototype.roundRect = function (
    x: number,
    y: number,
    w: number,
    h: number,
    radii?: number | DOMPointInit | Iterable<number | DOMPointInit>
  ) {
    const rawR = typeof radii === 'number' ? radii : Array.isArray(radii) ? Number(radii[0] ?? 0) : 0;
    const r = Math.max(0, Math.min(rawR, Math.abs(w) / 2, Math.abs(h) / 2));
    this.moveTo(x + r, y);
    this.arcTo(x + w, y, x + w, y + h, r);
    this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r);
    this.arcTo(x, y, x + w, y, r);
    this.closePath();
  };
}
import {
  applyTwoFingerGesture,
  beginShift,
  createInitialState,
  finishCustomerEarly,
  handlePointerDown,
  handlePointerMove,
  handlePointerUp,
  nextCustomer,
  propFaintingHead,
  selectTool,
  startCustomerCutting,
  stepGame,
  toggleZoom,
  triggerDistraction,
  worldToHeadLocal,
} from './game/engine';
import { GameEvents, GamePhase, HEAD_CX, HEAD_CY, ToolId, Vec2, WORLD_H, WORLD_W } from './game/types';
import { renderHudOverlays, renderMainCanvas, renderPortraitToCanvas } from './render/canvas';

const BEST_TIPS_KEY = 'barber-panic-best-tips-v1';

function loadBestTips(): number {
  try {
    const v = localStorage.getItem(BEST_TIPS_KEY);
    return v ? Math.max(0, parseInt(v, 10) || 0) : 0;
  } catch {
    return 0;
  }
}

function saveBestTips(tips: number): void {
  try {
    localStorage.setItem(BEST_TIPS_KEY, String(tips));
  } catch {
    // Ignore restricted storage in sandboxed iframes
  }
}

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

// HUD elements
const hudEl = document.getElementById('hud')!;
const toolDockEl = document.getElementById('tool-dock')!;
const refPeekBtn = document.getElementById('ref-peek-btn') as HTMLButtonElement;
const refMiniCanvas = document.getElementById('ref-mini-canvas') as HTMLCanvasElement;
const refMiniName = document.getElementById('ref-mini-name')!;
const timerPill = document.getElementById('timer-pill')!;
const timerValue = document.getElementById('timer-value')!;
const strikesRow = document.getElementById('strikes-row')!;
const angerPct = document.getElementById('anger-pct')!;
const angerFill = document.getElementById('anger-fill')!;
const customerBadge = document.getElementById('customer-badge')!;
const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;

// Reference zoom overlay
const refZoomOverlay = document.getElementById('ref-zoom-overlay')!;
const refZoomCanvas = document.getElementById('ref-zoom-canvas') as HTMLCanvasElement;
const refZoomTitle = document.getElementById('ref-zoom-title')!;
const refZoomTip = document.getElementById('ref-zoom-tip')!;

// Overlays
const titleScreen = document.getElementById('title-screen')!;
const startBtn = document.getElementById('start-btn') as HTMLButtonElement;
const bestScoreLine = document.getElementById('best-score-line')!;

const introScreen = document.getElementById('intro-screen')!;
const introCustomerTag = document.getElementById('intro-customer-tag')!;
const introRefCanvas = document.getElementById('intro-ref-canvas') as HTMLCanvasElement;
const introCutName = document.getElementById('intro-cut-name')!;
const introCutDesc = document.getElementById('intro-cut-desc')!;
const introTimeChip = document.getElementById('intro-time-chip')!;
const introPassChip = document.getElementById('intro-pass-chip')!;
const introGoBtn = document.getElementById('intro-go-btn') as HTMLButtonElement;

const resultScreen = document.getElementById('result-screen')!;
const resultBanner = document.getElementById('result-banner')!;
const resultRefCanvas = document.getElementById('result-ref-canvas') as HTMLCanvasElement;
const resultActualCanvas = document.getElementById('result-actual-canvas') as HTMLCanvasElement;
const resultScoreBig = document.getElementById('result-score-big')!;
const resultStars = document.getElementById('result-stars')!;
const resultQuote = document.getElementById('result-quote')!;
const resultBreakdown = document.getElementById('result-breakdown')!;
const nextBtn = document.getElementById('next-btn') as HTMLButtonElement;

const gameoverScreen = document.getElementById('gameover-screen')!;
const goServed = document.getElementById('go-served')!;
const goTips = document.getElementById('go-tips')!;
const goAvg = document.getElementById('go-avg')!;
const goBest = document.getElementById('go-best')!;
const restartBtn = document.getElementById('restart-btn') as HTMLButtonElement;

const toolButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.tool-btn'));
const doneBtn = document.getElementById('done-btn') as HTMLButtonElement;
const controlStripEl = document.getElementById('control-strip')!;
const gestureBadge = document.getElementById('gesture-badge')!;
const zoomBtn = document.getElementById('zoom-btn') as HTMLButtonElement;
const stallBtn = document.getElementById('stall-btn') as HTMLButtonElement;

const state = createInitialState(loadBestTips());
let lastSyncedPhase: GamePhase | null = null;
let renderScale = 1;
let renderOffsetX = 0;
let renderOffsetY = 0;
let currentZoom = 1;
let wasDistracted = false;

// Multi-touch pointer tracking for:
//  - 1 finger: cut / spray (or push/pull fainted head!)
//  - 2 fingers on normal play: pinch = brush size, twist = blade angle!
//  - 2 fingers when fainted: 1 finger props drooped head upright while other finger sprays Grow Spray!
const activePointers = new Map<number, { clientX: number; clientY: number; pointerType: string }>();
let cutPointerId: number | null = null;
let propPointerId: number | null = null;
let prevPinchDist: number | null = null;
let prevTwistAngle: number | null = null;
let gestureActive = false;

const ZOOM_PIVOT_X = HEAD_CX;
const ZOOM_PIVOT_Y = HEAD_CY - 8;

function resizeCanvas(): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));

  const scaleX = rect.width / WORLD_W;
  const scaleY = rect.height / WORLD_H;
  renderScale = Math.min(scaleX, scaleY);
  renderOffsetX = (rect.width - WORLD_W * renderScale) * 0.5;
  renderOffsetY = (rect.height - WORLD_H * renderScale) * 0.5;
}

function clientToWorld(clientX: number, clientY: number, pointerType?: string): Vec2 {
  const rect = canvas.getBoundingClientRect();
  const cx = clientX - rect.left;
  const cy = clientY - rect.top;
  // Convert viewport coords -> unzoomed world coords -> invert active head zoom!
  const unzoomedX = (cx - renderOffsetX) / renderScale;
  const unzoomedY = (cy - renderOffsetY) / renderScale;
  const touchLiftWorld = pointerType === 'touch' ? 24 / currentZoom : 0;
  return {
    x: ZOOM_PIVOT_X + (unzoomedX - ZOOM_PIVOT_X) / currentZoom,
    y: ZOOM_PIVOT_Y + (unzoomedY - ZOOM_PIVOT_Y) / currentZoom - touchLiftWorld,
  };
}

function formatTimer(sec: number): string {
  const whole = Math.ceil(sec);
  const mins = Math.floor(whole / 60);
  const rem = whole % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

function syncBestScore(): void {
  if (state.bestShiftTips > 0) {
    saveBestTips(state.bestShiftTips);
    bestScoreLine.textContent = `🏆 Best Shift Tips: $${state.bestShiftTips}`;
    bestScoreLine.classList.remove('hidden');
  } else {
    bestScoreLine.classList.add('hidden');
  }
}

function formatBladeDir(angleRad: number): string {
  const deg = (angleRad * 180) / Math.PI; // -175 .. -5
  if (deg < -112) return '↖ NW';
  if (deg > -68) return '↗ NE';
  return '↑ N';
}

function syncToolButtons(): void {
  for (const btn of toolButtons) {
    btn.classList.toggle('active', btn.dataset.tool === state.activeTool);
  }
  gestureBadge.textContent = `🤏 ${state.brushScale.toFixed(1)}x • ${formatBladeDir(state.bladeAngle)}`;
  gestureBadge.classList.toggle('adjusting', gestureActive);
  zoomBtn.textContent = state.zoomed ? '🔍 1.6x' : '🔍 1x';
  zoomBtn.classList.toggle('active', state.zoomed);

  stallBtn.textContent = state.distraction
    ? `🧖 ${state.distraction.remaining.toFixed(0)}s`
    : `🧖 STALL (${state.stallsRemaining})`;
  stallBtn.classList.toggle('disabled', state.stallsRemaining <= 0 && !state.distraction);
}

function syncHud(): void {
  timerValue.textContent = formatTimer(state.timeRemaining);
  timerPill.classList.toggle('warn', state.timeRemaining <= 10 && state.timeRemaining > 5);
  timerPill.classList.toggle('danger', state.timeRemaining <= 5);

  const angerRounded = Math.round(state.anger);
  angerPct.textContent = `${angerRounded}%`;
  angerFill.style.width = `${angerRounded}%`;

  const vipStar = state.customer.isVip ? ' ★VIP' : '';
  customerBadge.textContent = `#${state.customerIndex} ${state.customer.name}${vipStar} • $${state.totalTips}`;

  const dots = strikesRow.querySelectorAll('.strike-dot');
  dots.forEach((dot, idx) => {
    dot.classList.toggle('used', idx < state.strikes);
  });
}

function populateIntro(): void {
  const vipLabel = state.customer.isVip ? ' • ★ VIP PERFECTIONIST' : '';
  introCustomerTag.textContent = `CUSTOMER #${state.customerIndex} • ${state.customer.name.toUpperCase()}${vipLabel}`;
  introCutName.textContent = state.haircut.name;
  introCutDesc.textContent = state.haircut.promptQuote;
  introTimeChip.textContent = `⏱ ${state.timeLimit}s`;
  introPassChip.textContent = `🎯 ${state.passThreshold}%+`;

  renderPortraitToCanvas(introRefCanvas, state.customer, state.strands, true);
  renderPortraitToCanvas(refMiniCanvas, state.customer, state.strands, true);
  renderPortraitToCanvas(refZoomCanvas, state.customer, state.strands, true);
  refMiniName.textContent = state.haircut.shortName;
  refZoomTitle.textContent = state.haircut.name;
  refZoomTip.textContent = state.haircut.tipText;
}

function populateReveal(): void {
  const ev = state.lastEvaluation;
  if (!ev) return;

  resultBanner.textContent = ev.banner;
  resultBanner.classList.toggle('fail', !ev.passed);
  resultScoreBig.textContent =
    ev.walkoutReason === 'anger' || ev.walkoutReason === 'timeAndAnger'
      ? `ANGER 100% — WALKOUT!`
      : `${ev.matchScore}% MATCH`;
  resultStars.textContent = '★'.repeat(ev.stars) + '☆'.repeat(3 - ev.stars);
  resultQuote.textContent = ev.quote;

  renderPortraitToCanvas(resultRefCanvas, state.customer, state.strands, true);
  renderPortraitToCanvas(
    resultActualCanvas,
    state.customer,
    state.strands,
    false,
    ev.passed ? 10 : 95,
    state.nickMarks
  );

  const chips: string[] = [];
  if (state.baldRatio >= 0.88) {
    chips.push(`<span class="breakdown-chip good">✨ SHINY CUE-BALL!</span>`);
    if (state.haircut.id !== 'bald' && !ev.passed) {
      resultQuote.textContent = '"WAIT... DID YOU JUST SHAVE ME COMPLETELY BALD?!"';
    }
  }
  if (ev.passed) {
    chips.push(`<span class="breakdown-chip good">💵 +$${ev.tipEarned} Tip</span>`);
    if (ev.speedBonus > 0) {
      chips.push(`<span class="breakdown-chip good">⚡ +$${ev.speedBonus} Speed</span>`);
    }
  } else {
    chips.push(`<span class="breakdown-chip bad">❌ Strike ${state.strikes}/${state.maxStrikes}</span>`);
  }
  if (ev.overcutPenalty > 4) {
    chips.push(`<span class="breakdown-chip bad">✂️ Over-cut -${ev.overcutPenalty}%</span>`);
  }
  if (ev.excessPenalty > 6) {
    chips.push(`<span class="breakdown-chip">📏 Missed hair -${ev.excessPenalty}%</span>`);
  }
  if (state.nicksCount > 0) {
    chips.push(`<span class="breakdown-chip bad">🩹 ${state.nicksCount} Nick${state.nicksCount > 1 ? 's' : ''}</span>`);
  }
  resultBreakdown.innerHTML = chips.join('');

  nextBtn.textContent = state.strikes >= state.maxStrikes ? 'SEE SHIFT REPORT' : 'NEXT CUSTOMER';
  syncBestScore();
}

function populateGameOver(): void {
  const avg = state.servedCount > 0 ? Math.round(state.scoreSum / state.servedCount) : 0;
  goServed.textContent = String(state.servedCount);
  goTips.textContent = `$${state.totalTips}`;
  goAvg.textContent = `${avg}%`;
  goBest.textContent = `$${state.bestShiftTips}`;
  syncBestScore();
}

function syncPhaseScreens(): void {
  if (lastSyncedPhase === state.phase) return;
  lastSyncedPhase = state.phase;

  refZoomOverlay.classList.add('hidden');
  titleScreen.classList.toggle('hidden', state.phase !== 'title');
  introScreen.classList.toggle('hidden', state.phase !== 'intro');
  resultScreen.classList.toggle('hidden', state.phase !== 'reveal');
  gameoverScreen.classList.toggle('hidden', state.phase !== 'gameover');

  const showHud = state.phase === 'playing' || state.phase === 'walkout';
  hudEl.classList.toggle('hidden', !showHud);
  toolDockEl.classList.toggle('hidden', state.phase !== 'playing');
  controlStripEl.classList.toggle('hidden', state.phase !== 'playing');
  if (state.phase === 'playing') syncToolButtons();

  if (state.phase !== 'playing') {
    sfx.stopClipperHum();
    activePointers.clear();
    cutPointerId = null;
    propPointerId = null;
    state.headProppedByTouch = false;
    prevPinchDist = null;
    prevTwistAngle = null;
    gestureActive = false;
  }

  if (state.phase === 'title') syncBestScore();
  if (state.phase === 'intro') populateIntro();
  if (state.phase === 'reveal') populateReveal();
  if (state.phase === 'gameover') populateGameOver();
}

function playEventsAudio(ev: GameEvents): void {
  if (ev.cutSnips > 0) {
    if (state.activeTool === 'scissors') sfx.playSnip();
    else if (state.activeTool === 'razor') sfx.playRazorScrape();
    else sfx.modulateClipper(true);
  } else if (state.activeTool === 'clippers' && state.pointerDown) {
    sfx.modulateClipper(false);
  }

  if (ev.growSprayed > 0) sfx.playGrowSpray();
  if (ev.razorSnagTriggered) sfx.playRazorSnag();
  if (ev.overcutTriggered) sfx.playOvercut();
  if (ev.faintTriggered) sfx.playFaint();
  if (ev.faintRecovered) sfx.playFaintRecover();
  if (ev.timeBonusSec > 0) sfx.playTimeBonus();
  if (ev.nickZone) sfx.playNick();
  if (ev.hazardTelegraph === 'sneeze') sfx.playSneezeInhale();
  else if (ev.hazardTelegraph) sfx.playHazardWarn();
  if (ev.hazardTriggered === 'sneeze') sfx.playSneezeBurst();
  if (ev.distractionTriggered) sfx.playDistraction(ev.distractionTriggered);
  if (ev.urgentTick) sfx.playUrgentTick();
  if (ev.walkoutTriggered) sfx.playWalkout();
  if (ev.revealPassed !== null) sfx.playReveal(ev.revealPassed);
}

// ---------- UI LISTENERS ----------
startBtn.addEventListener('click', () => {
  sfx.unlock();
  beginShift(state);
  syncToolButtons();
  syncPhaseScreens();
});

introGoBtn.addEventListener('click', () => {
  sfx.unlock();
  startCustomerCutting(state);
  syncPhaseScreens();
});

introScreen.addEventListener('click', (e) => {
  if (e.target === introScreen) {
    sfx.unlock();
    startCustomerCutting(state);
    syncPhaseScreens();
  }
});

nextBtn.addEventListener('click', () => {
  sfx.unlock();
  nextCustomer(state);
  syncPhaseScreens();
});

restartBtn.addEventListener('click', () => {
  sfx.unlock();
  beginShift(state);
  syncToolButtons();
  syncPhaseScreens();
});

for (const btn of toolButtons) {
  btn.addEventListener('click', () => {
    sfx.unlock();
    const tool = btn.dataset.tool as ToolId;
    selectTool(state, tool);
    syncToolButtons();
    if (tool !== 'clippers') sfx.stopClipperHum();
  });
}

zoomBtn.addEventListener('click', () => {
  sfx.unlock();
  toggleZoom(state);
  syncToolButtons();
});

stallBtn.addEventListener('click', () => {
  sfx.unlock();
  const ev = triggerDistraction(state);
  playEventsAudio(ev);
  syncToolButtons();
});

// Desktop convenience fallback: wheel = pinch size, Q/E = two-finger twist angle
canvas.addEventListener(
  'wheel',
  (e) => {
    if (state.phase !== 'playing') return;
    e.preventDefault();
    const ratio = e.deltaY < 0 ? 1.08 : 0.92;
    applyTwoFingerGesture(state, ratio, 0);
    syncToolButtons();
  },
  { passive: false }
);

window.addEventListener('keydown', (e) => {
  if (state.phase !== 'playing') return;
  if (e.key === 'q' || e.key === 'Q') {
    applyTwoFingerGesture(state, 1, -0.22);
    syncToolButtons();
  } else if (e.key === 'e' || e.key === 'E') {
    applyTwoFingerGesture(state, 1, 0.22);
    syncToolButtons();
  }
});

doneBtn.addEventListener('click', () => {
  sfx.unlock();
  const ev = finishCustomerEarly(state);
  playEventsAudio(ev);
  syncPhaseScreens();
});

refPeekBtn.addEventListener('click', () => {
  sfx.unlock();
  refZoomOverlay.classList.remove('hidden');
});

refZoomOverlay.addEventListener('click', () => {
  refZoomOverlay.classList.add('hidden');
});

muteBtn.addEventListener('click', () => {
  sfx.unlock();
  const muted = sfx.toggleMute();
  muteBtn.textContent = muted ? '🔇' : '🔊';
});

function isInFaintPropGrabZone(worldPos: Vec2): boolean {
  if (!state.faint.active) return false;
  const local = worldToHeadLocal(state, worldPos);
  const grabY = state.faint.droopDir > 0 ? 74 : -70;
  return Math.abs(local.x) <= 78 && Math.abs(local.y - grabY) <= 44;
}

function shortestAngleDiff(nextAngle: number, prevAngle: number): number {
  let diff = nextAngle - prevAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

// ---------- MULTI-TOUCH CANVAS POINTER INPUT ----------
canvas.addEventListener('pointerdown', (e) => {
  if (state.phase !== 'playing') return;
  e.preventDefault();
  sfx.unlock();
  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, {
    clientX: e.clientX,
    clientY: e.clientY,
    pointerType: e.pointerType,
  });

  const worldPos = clientToWorld(e.clientX, e.clientY, e.pointerType);

  // 1. If customer fainted and this finger grabs the drooped head prop zone, dedicate it to propping the head!
  if (state.faint.active && propPointerId === null && isInFaintPropGrabZone(worldPos)) {
    propPointerId = e.pointerId;
    state.headProppedByTouch = true;
    propFaintingHead(state, 0.45);
    return;
  }

  // 2. Two fingers down (and not propping a fainted head): enter Pinch (Size) + Twist (Angle) mode!
  if (activePointers.size >= 2 && propPointerId === null) {
    handlePointerUp(state);
    sfx.stopClipperHum();
    cutPointerId = null;
    const pts = Array.from(activePointers.values());
    const dx = pts[1].clientX - pts[0].clientX;
    const dy = pts[1].clientY - pts[0].clientY;
    prevPinchDist = Math.max(20, Math.hypot(dx, dy));
    prevTwistAngle = Math.atan2(dy, dx);
    gestureActive = true;
    syncToolButtons();
    return;
  }

  // 3. Single active cutting/spraying finger (works simultaneously with propPointerId during faint rescue!)
  if (cutPointerId === null) {
    cutPointerId = e.pointerId;
    if (state.activeTool === 'clippers') {
      sfx.startClipperHum();
    }
    const ev = handlePointerDown(state, worldPos);
    playEventsAudio(ev);
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (state.phase !== 'playing') return;
  const prevEntry = activePointers.get(e.pointerId);
  if (prevEntry) {
    const deltaY = e.clientY - prevEntry.clientY;
    activePointers.set(e.pointerId, {
      clientX: e.clientX,
      clientY: e.clientY,
      pointerType: e.pointerType,
    });

    // Propping fainted head upright with left finger!
    if (e.pointerId === propPointerId) {
      state.headProppedByTouch = true;
      // Pushing upward when slumped forward (droopDir > 0) or pulling downward when drooped back (droopDir < 0)
      const helpfulMove = state.faint.droopDir > 0 ? deltaY < 2 : deltaY > -2;
      propFaintingHead(state, helpfulMove ? 0.16 : 0.06);
      return;
    }

    // Two-finger pinch (size) + twist (angle)
    if (gestureActive && activePointers.size >= 2 && propPointerId === null) {
      const pts = Array.from(activePointers.values());
      const dx = pts[1].clientX - pts[0].clientX;
      const dy = pts[1].clientY - pts[0].clientY;
      const dist = Math.max(20, Math.hypot(dx, dy));
      const angle = Math.atan2(dy, dx);

      if (prevPinchDist !== null && prevTwistAngle !== null) {
        const scaleRatio = dist / prevPinchDist;
        const angleDelta = shortestAngleDiff(angle, prevTwistAngle);
        applyTwoFingerGesture(state, scaleRatio, angleDelta);
        syncToolButtons();
      }
      prevPinchDist = dist;
      prevTwistAngle = angle;
      return;
    }
  }

  if (cutPointerId !== null && e.pointerId !== cutPointerId) return;
  const ev = handlePointerMove(state, clientToWorld(e.clientX, e.clientY, e.pointerType));
  playEventsAudio(ev);
});

function releasePointer(e: PointerEvent): void {
  activePointers.delete(e.pointerId);

  if (e.pointerId === propPointerId) {
    propPointerId = null;
    state.headProppedByTouch = false;
  }

  if (e.pointerId === cutPointerId) {
    cutPointerId = null;
    handlePointerUp(state);
    sfx.stopClipperHum();
  }

  if (activePointers.size < 2 && gestureActive) {
    gestureActive = false;
    prevPinchDist = null;
    prevTwistAngle = null;
    syncToolButtons();
  }
}

canvas.addEventListener('pointerup', releasePointer);
canvas.addEventListener('pointercancel', releasePointer);

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
syncToolButtons();
syncPhaseScreens();

// ---------- MAIN ANIMATION LOOP ----------
let prevTime = performance.now();

function frame(now: number): void {
  const dt = Math.min(0.05, (now - prevTime) / 1000);
  prevTime = now;

  const ev = stepGame(state, dt);
  playEventsAudio(ev);
  syncPhaseScreens();
  const isDistracted = Boolean(state.distraction);
  if (state.phase === 'playing' || state.phase === 'walkout') {
    syncHud();
    if (state.phase === 'playing' && (isDistracted || wasDistracted)) {
      syncToolButtons();
    }
  }
  wasDistracted = isDistracted;

  // Smooth zoom easing centered on the customer's head
  const targetZoom = state.phase === 'playing' && state.zoomed ? 1.58 : 1.0;
  currentZoom += (targetZoom - currentZoom) * Math.min(1, dt * 12);

  // Render full-DPI scaled world canvas
  const dpr = canvas.width / Math.max(1, canvas.getBoundingClientRect().width);
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Fill full screen cleanly before applying logical world scale
  ctx.fillStyle = '#234652';
  ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);
  ctx.translate(renderOffsetX, renderOffsetY);
  ctx.scale(renderScale, renderScale);
  ctx.save();
  if (Math.abs(currentZoom - 1) > 0.002) {
    ctx.translate(ZOOM_PIVOT_X, ZOOM_PIVOT_Y);
    ctx.scale(currentZoom, currentZoom);
    ctx.translate(-ZOOM_PIVOT_X, -ZOOM_PIVOT_Y);
  }
  renderMainCanvas(ctx, state, now / 1000, true);
  ctx.restore();
  renderHudOverlays(ctx, state, now / 1000);
  ctx.restore();

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
