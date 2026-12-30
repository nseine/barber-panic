import {
  applyToolStroke,
  computeBaldRatio,
  createStrandsForHaircut,
  evaluateHairMatch,
  getBladeEdgeOffset,
  stepHairPhysics,
} from './hair';
import { generateCustomerAppearance, getHaircutForCustomer } from './haircuts';
import {
  ActiveHazard,
  DistractionType,
  FaintState,
  GameEvents,
  GameState,
  HazardType,
  HEAD_CX,
  HEAD_CY,
  MAX_STRIKES,
  NickZoneId,
  RoundEvaluation,
  ToolId,
  Vec2,
} from './types';

const NICK_COOLDOWN_SEC = 0.45;
const RAZOR_SNAG_COOLDOWN_SEC = 0.55;
const WALKOUT_ANIM_SEC = 1.35;
const STALLS_PER_CUSTOMER = 3;
const CLEAN_CUTS_PER_TIME_BONUS = 12;
const TIME_BONUS_AMOUNT = 2;
const FAINT_SHOCK_THRESHOLD = 1.35;
const DEFAULT_BLADE_ANGLE = -Math.PI * 0.75; // NW (up-left)

const DISTRACTION_DECK: { type: DistractionType; duration: number; angerDrop: number; quote: string }[] = [
  {
    type: 'hotTowel',
    duration: 4.6,
    angerDrop: 24,
    quote: 'HOT TOWEL! "Mmm, eucalyptus! Can\'t see a thing!"',
  },
  {
    type: 'powderCloud',
    duration: 4.0,
    angerDrop: 20,
    quote: 'POOF! "Trust the process, boss!"',
  },
  {
    type: 'magazine',
    duration: 4.4,
    angerDrop: 22,
    quote: '"Read this gossip mag while I blend!"',
  },
];

const OVERCUT_SHOUTS = [
  'HEY! TOO SHORT!',
  'MY HAIR!!',
  'WHOA, EASY!!',
  'NOT THERE!!',
  'ARE YOU BLIND?!',
];

const NICK_SHOUTS: Record<NickZoneId, string[]> = {
  leftEar: ['MY EAR!!', 'OUCH! WATCH THE EAR!'],
  rightEar: ['OWW! MY EAR!!', 'CAREFUL WITH THE EAR!'],
  face: ['EYES!! WATCH MY FACE!', 'OW! MY FOREHEAD!'],
  neck: ['YOWCH! MY NECK!', 'EASY ON THE NECK!'],
};

const WALKOUT_QUOTES = [
  '"I AM CALLING MY LAWYER!"',
  '"WORST BARBER ON EARTH!!"',
  '"I HAVE TO WEAR A HAT FOR A YEAR!!"',
  '"KEEP YOUR SCISSORS AWAY FROM ME!!"',
];

function emptyEvents(): GameEvents {
  return {
    cutSnips: 0,
    growSprayed: 0,
    overcutTriggered: false,
    razorSnagTriggered: false,
    faintTriggered: false,
    faintRecovered: false,
    timeBonusSec: 0,
    nickZone: null,
    hazardTelegraph: null,
    hazardTriggered: null,
    distractionTriggered: null,
    walkoutTriggered: false,
    urgentTick: false,
    revealPassed: null,
  };
}

function emptyFaint(): FaintState {
  return {
    active: false,
    droopDir: 1,
    droopAmount: 0,
    recoveryNeeded: 8,
    recoveryProgress: 0,
    proppedTimer: 0,
  };
}

function emptyHazard(): ActiveHazard {
  return {
    type: 'sneeze',
    stage: 'none',
    timer: 0,
    duration: 0,
    direction: 1,
    callout: '',
  };
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function worldToHeadLocal(state: GameState, world: Vec2): Vec2 {
  const dx = world.x - (HEAD_CX + state.headOffsetX);
  const dy = world.y - (HEAD_CY + state.headOffsetY);
  const cos = Math.cos(-state.headRotation);
  const sin = Math.sin(-state.headRotation);
  return {
    x: dx * cos - dy * sin,
    y: dx * sin + dy * cos,
  };
}

export function headLocalToWorld(state: GameState, local: Vec2): Vec2 {
  const cos = Math.cos(state.headRotation);
  const sin = Math.sin(state.headRotation);
  return {
    x: HEAD_CX + state.headOffsetX + local.x * cos - local.y * sin,
    y: HEAD_CY + state.headOffsetY + local.x * sin + local.y * cos,
  };
}

function setupCustomerRound(state: GameState, customerIndex: number): void {
  const haircut = getHaircutForCustomer(customerIndex);
  const customer = generateCustomerAppearance(customerIndex);
  const strands = createStrandsForHaircut(haircut);

  // Generous starting clocks that still tighten across the shift + replenish on good cutting!
  const timeReduction = Math.min(9, Math.floor((customerIndex - 1) * 0.9));
  const timeLimit = Math.max(25, haircut.baseTimeSec - timeReduction);
  const passThreshold = Math.min(75, haircut.basePassScore + (customer.isVip ? 4 : 0));

  state.customerIndex = customerIndex;
  state.haircut = haircut;
  state.customer = customer;
  state.strands = strands;
  state.clippings = [];
  state.sparks = [];
  state.nickMarks = [];

  state.timeLimit = timeLimit;
  state.timeRemaining = timeLimit;
  state.lastWholeSecond = Math.ceil(timeLimit);
  state.passThreshold = passThreshold;
  state.anger = customer.isVip ? 10 : 0;
  state.nicksCount = 0;
  state.nickCooldowns = { leftEar: 0, rightEar: 0, face: 0, neck: 0 };
  state.stallsRemaining = STALLS_PER_CUSTOMER;
  state.distraction = null;
  state.baldRatio = 0;
  state.zoomed = false;
  state.shockAccumulator = 0;
  state.faint = emptyFaint();
  state.headProppedByTouch = false;
  state.cleanCutProgress = 0;
  state.timeBonusFlash = 0;
  state.lastTimeBonusText = '';
  state.razorSnagCooldown = 0;

  state.headOffsetX = 0;
  state.headOffsetY = 0;
  state.headRotation = 0;
  state.prevHeadOffsetX = 0;
  state.prevHeadOffsetY = 0;
  state.prevHeadRotation = 0;

  state.pointerDown = false;
  state.pointerWorld = null;
  state.prevPointerLocal = null;

  state.hazard = emptyHazard();
  state.nextHazardIn = Math.max(2.6, 5.8 - customerIndex * 0.35);

  state.screenShake = 0;
  state.angerFlash = 0;
  state.callout = null;
  state.walkoutTimer = 0;
  state.introTimer = 0;
  state.lastEvaluation = null;
  state.phase = 'intro';
}

export function createInitialState(bestShiftTips = 0): GameState {
  const haircut = getHaircutForCustomer(1);
  const customer = generateCustomerAppearance(1);
  const state: GameState = {
    phase: 'title',
    customerIndex: 1,
    strikes: 0,
    maxStrikes: MAX_STRIKES,
    totalTips: 0,
    servedCount: 0,
    scoreSum: 0,
    streak: 0,
    bestStreak: 0,
    bestShiftTips,

    haircut,
    customer,
    strands: createStrandsForHaircut(haircut),
    clippings: [],
    sparks: [],
    nickMarks: [],

    activeTool: 'clippers',
    bladeAngle: DEFAULT_BLADE_ANGLE,
    brushScale: 1.0,
    zoomed: false,
    stallsRemaining: STALLS_PER_CUSTOMER,
    distraction: null,
    baldRatio: 0,
    shockAccumulator: 0,
    faint: emptyFaint(),
    headProppedByTouch: false,
    cleanCutProgress: 0,
    timeBonusFlash: 0,
    lastTimeBonusText: '',
    razorSnagCooldown: 0,
    timeRemaining: haircut.baseTimeSec,
    timeLimit: haircut.baseTimeSec,
    passThreshold: haircut.basePassScore,
    anger: 0,
    nicksCount: 0,
    nickCooldowns: { leftEar: 0, rightEar: 0, face: 0, neck: 0 },

    headOffsetX: 0,
    headOffsetY: 0,
    headRotation: 0,
    prevHeadOffsetX: 0,
    prevHeadOffsetY: 0,
    prevHeadRotation: 0,

    pointerDown: false,
    pointerWorld: null,
    prevPointerLocal: null,

    hazard: emptyHazard(),
    nextHazardIn: 5,

    screenShake: 0,
    angerFlash: 0,
    callout: null,
    walkoutTimer: 0,
    introTimer: 0,
    lastWholeSecond: haircut.baseTimeSec,

    lastEvaluation: null,
  };
  return state;
}

export function beginShift(state: GameState): void {
  state.strikes = 0;
  state.totalTips = 0;
  state.servedCount = 0;
  state.scoreSum = 0;
  state.streak = 0;
  state.bestStreak = 0;
  state.activeTool = 'clippers';
  state.bladeAngle = DEFAULT_BLADE_ANGLE;
  state.brushScale = 1.0;
  state.zoomed = false;
  setupCustomerRound(state, 1);
}

export function startCustomerCutting(state: GameState): void {
  if (state.phase !== 'intro') return;
  state.phase = 'playing';
  state.callout = {
    text: state.haircut.shortName + '!',
    tone: 'info',
    remaining: 1.3,
    duration: 1.3,
  };
}

export function selectTool(state: GameState, tool: ToolId): void {
  state.activeTool = tool;
}

/**
 * Multi-touch pinch (scaleRatio) & two-finger twist (angleDeltaRad) control for brush size & blade direction!
 */
export function applyTwoFingerGesture(
  state: GameState,
  scaleRatio: number,
  angleDeltaRad: number
): void {
  if (Number.isFinite(scaleRatio) && scaleRatio > 0) {
    state.brushScale = Math.max(0.55, Math.min(1.75, state.brushScale * scaleRatio));
  }
  if (Number.isFinite(angleDeltaRad)) {
    state.bladeAngle = Math.max(
      -Math.PI * 0.96,
      Math.min(-Math.PI * 0.04, state.bladeAngle + angleDeltaRad)
    );
  }
}

/**
 * Pushes or pulls a fainting customer's drooping head back upright (left finger prop!).
 */
export function propFaintingHead(state: GameState, amount = 0.35): void {
  if (!state.faint.active) return;
  state.faint.droopAmount = Math.max(0, state.faint.droopAmount - amount);
  if (state.faint.droopAmount < 0.35) {
    state.faint.proppedTimer = Math.max(state.faint.proppedTimer, 2.4);
  }
}

export function toggleZoom(state: GameState): void {
  state.zoomed = !state.zoomed;
}

export function triggerDistraction(state: GameState): GameEvents {
  const events = emptyEvents();
  if (state.phase !== 'playing' || state.stallsRemaining <= 0) return events;

  const usedIdx = STALLS_PER_CUSTOMER - state.stallsRemaining;
  const pick = DISTRACTION_DECK[usedIdx % DISTRACTION_DECK.length];
  state.stallsRemaining--;
  state.anger = Math.max(0, state.anger - pick.angerDrop);
  state.distraction = {
    type: pick.type,
    remaining: pick.duration,
    duration: pick.duration,
    quote: pick.quote,
  };
  events.distractionTriggered = pick.type;
  setCallout(state, pick.quote, 'happy', 1.8);
  return events;
}

function setCallout(
  state: GameState,
  text: string,
  tone: 'info' | 'warn' | 'danger' | 'happy',
  duration = 1.2
): void {
  state.callout = { text, tone, remaining: duration, duration };
}

function detectNickZone(local: Vec2): NickZoneId | null {
  // Outer protruding ear lobes only — clear of sideburn roots at x = ±70
  if ((local.x + 86) ** 2 + (local.y - 12) ** 2 <= 12 * 12) return 'leftEar';
  if ((local.x - 86) ** 2 + (local.y - 12) ** 2 <= 12 * 12) return 'rightEar';
  // Lower face (eyes/nose/mouth below y = +10) — keeps forehead & bang-trimming completely safe
  const fx = local.x / 42;
  const fy = (local.y - 44) / 34;
  if (fx * fx + fy * fy <= 1) return 'face';
  // Lower neck right above the barber cape collar
  const nx = local.x / 26;
  const ny = (local.y - 118) / 13;
  if (nx * nx + ny * ny <= 1) return 'neck';
  return null;
}

function triggerWalkout(state: GameState, reason: 'anger' | 'timeAndAnger', events: GameEvents): void {
  state.phase = 'walkout';
  state.walkoutTimer = WALKOUT_ANIM_SEC;
  state.pointerDown = false;
  state.prevPointerLocal = null;
  state.strikes = Math.min(state.maxStrikes, state.strikes + 1);
  state.streak = 0;
  state.screenShake = 14;
  state.angerFlash = 1;
  events.walkoutTriggered = true;

  const evalBreakdown = evaluateHairMatch(state.strands, state.nicksCount);
  state.lastEvaluation = {
    matchScore: evalBreakdown.matchScore,
    excessPenalty: evalBreakdown.excessPenalty,
    overcutPenalty: evalBreakdown.overcutPenalty,
    nickPenalty: evalBreakdown.nickPenalty,
    stars: 0,
    passed: false,
    walkoutReason: reason,
    tipEarned: 0,
    speedBonus: 0,
    banner: reason === 'timeAndAnger' ? "TIME'S UP — WALKOUT!" : 'CUSTOMER WALKED OUT!',
    quote: pickRandom(WALKOUT_QUOTES),
  };

  setCallout(state, 'THAT DOES IT! I AM OUT!', 'danger', 1.5);
}

function addAnger(state: GameState, amount: number, events: GameEvents): void {
  if (state.phase !== 'playing' || amount <= 0) return;
  state.anger = Math.min(100, state.anger + amount);
  state.angerFlash = Math.min(1, state.angerFlash + 0.55);
  if (state.anger >= 100) {
    triggerWalkout(state, 'anger', events);
  }
}

function applyStrokeAndHazards(
  state: GameState,
  p1Local: Vec2,
  p2Local: Vec2,
  events: GameEvents
): void {
  if (state.phase !== 'playing') return;

  // Offset stroke to the directional active blade edge (continuous bladeAngle + brushScale)
  const edge = getBladeEdgeOffset(state.activeTool, state.bladeAngle, state.brushScale);
  const b1: Vec2 = { x: p1Local.x + edge.x, y: p1Local.y + edge.y };
  const b2: Vec2 = { x: p2Local.x + edge.x, y: p2Local.y + edge.y };

  // 1. Apply tool stroke (cut hair, snag razor on long hair, or spray Grow Spray!)
  const cutRes = applyToolStroke(
    state.strands,
    state.activeTool,
    b1,
    b2,
    state.customer.hairColor,
    state.customer.irritability,
    (pt) => headLocalToWorld(state, pt),
    { brushScale: state.brushScale, bladeAngle: state.bladeAngle }
  );

  if (cutRes.strandsCut > 0 || cutRes.strandsGrown > 0) {
    state.baldRatio = computeBaldRatio(state.strands);
  }

  if (cutRes.newClippings.length > 0) {
    state.clippings.push(...cutRes.newClippings);
    if (state.clippings.length > 160) {
      state.clippings.splice(0, state.clippings.length - 160);
    }
  }
  if (cutRes.sparks.length > 0) {
    state.sparks.push(...cutRes.sparks);
  }

  events.cutSnips += cutRes.strandsCut;
  events.growSprayed += cutRes.strandsGrown;

  // Hair Growth Spray rescue! If the customer fainted, propping their head upright + spraying wakes them up!
  if (state.activeTool === 'growSpray') {
    if (cutRes.strandsGrown > 0) {
      if (state.faint.active) {
        if (state.faint.droopAmount < 0.45) {
          state.faint.recoveryProgress += cutRes.strandsGrown;
          state.anger = Math.max(0, state.anger - cutRes.strandsGrown * 0.6);
          if (state.faint.recoveryProgress >= state.faint.recoveryNeeded) {
            state.faint = emptyFaint();
            state.shockAccumulator = 0;
            state.anger = Math.max(0, state.anger - 16);
            events.faintRecovered = true;
            setCallout(state, 'WHOA! I MUST\'VE DREAMED THAT!', 'happy', 1.6);
          }
        } else {
          setCallout(
            state,
            state.faint.droopDir > 0
              ? 'PUSH THEIR HEAD UP FIRST!'
              : 'PULL THEIR HEAD BACK UP FIRST!',
            'warn',
            1.1
          );
        }
      } else {
        // Spraying outside a faint also calms a little anger
        state.anger = Math.max(0, state.anger - cutRes.strandsGrown * 0.35);
      }
    }
    return; // Grow spray never nicks skin!
  }

  // Razor snag penalty if used directly on untrimmed long hair (> 0.42)
  if (cutRes.razorSnagCount > 0 && state.razorSnagCooldown <= 0) {
    state.razorSnagCooldown = RAZOR_SNAG_COOLDOWN_SEC;
    state.cleanCutProgress = 0;
    events.razorSnagTriggered = true;
    state.screenShake = Math.max(state.screenShake, 8.5);
    setCallout(state, 'YOWCH! TRIM SHORT BEFORE BLADE!', 'danger', 1.45);
    addAnger(state, Math.round(15 * state.customer.irritability), events);
  }

  if (state.phase !== 'playing') return;

  // Clean cutting streak -> arcade time replenishment!
  if (cutRes.cleanCutCount > 0 && cutRes.overcutCount === 0 && cutRes.razorSnagCount === 0) {
    state.cleanCutProgress += cutRes.cleanCutCount;
    while (state.cleanCutProgress >= CLEAN_CUTS_PER_TIME_BONUS) {
      state.cleanCutProgress -= CLEAN_CUTS_PER_TIME_BONUS;
      state.timeRemaining = Math.min(state.timeLimit + 10, state.timeRemaining + TIME_BONUS_AMOUNT);
      events.timeBonusSec += TIME_BONUS_AMOUNT;
      state.timeBonusFlash = 1.0;
      state.lastTimeBonusText = `+${TIME_BONUS_AMOUNT}s CLEAN!`;
    }
  }

  // Over-cut anger & Shock/Faint trigger!
  // If the customer is blinded/distracted (hot towel / powder / magazine), they CANNOT see over-cuts!
  if (cutRes.overcutAngerDelta > 0 && !state.distraction) {
    state.cleanCutProgress = 0;
    events.overcutTriggered = true;
    state.screenShake = Math.max(state.screenShake, 6.0);

    // Accumulate chunk shock -> customer gasps & faints, head droops back or forward!
    // Triggering faint BEFORE instant walkout gives the player a frantic chance to prop their head & spray Grow Spray!
    let justFainted = false;
    if (!state.faint.active) {
      state.shockAccumulator += cutRes.overcutShockDelta;
      if (state.shockAccumulator >= FAINT_SHOCK_THRESHOLD) {
        const dir: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
        state.faint = {
          active: true,
          droopDir: dir,
          droopAmount: 0.35,
          recoveryNeeded: 8,
          recoveryProgress: 0,
          proppedTimer: 0,
        };
        state.shockAccumulator = 0;
        events.faintTriggered = true;
        justFainted = true;
        state.screenShake = Math.max(state.screenShake, 9);
        setCallout(
          state,
          dir > 0 ? 'GASP! PUSH HEAD UP + GROW!' : 'GASP! PULL HEAD DOWN + GROW!',
          'danger',
          2.2
        );
      } else if (!state.callout || state.callout.tone !== 'danger') {
        setCallout(state, pickRandom(OVERCUT_SHOUTS), 'warn', 1.1);
      }
    }

    const cappedAnger = Math.min(44, cutRes.overcutAngerDelta);
    if (justFainted && state.anger + cappedAnger >= 95) {
      state.anger = Math.max(state.anger, 88);
      state.angerFlash = 0.85;
    } else {
      addAnger(state, cappedAnger, events);
    }
  }

  if (state.phase !== 'playing') return;

  // 2. Check sensitive skin / ear / face / neck nicks at the active directional blade edge.
  //    Scissors are safe around the face (precision bang-shaping strategy!),
  //    and actively slicing hair shields face/neck (or shaggy hair over ears).
  const midEdge: Vec2 = { x: (b1.x + b2.x) / 2, y: (b1.y + b2.y) / 2 };
  const hitZone = detectNickZone(b2) ?? detectNickZone(midEdge);
  if (hitZone === 'face' && state.activeTool === 'scissors') return;
  if (
    hitZone &&
    cutRes.strandsCut > 0 &&
    (hitZone === 'face' || hitZone === 'neck' || cutRes.strandsCut >= 3)
  ) {
    return;
  }
  if (hitZone && state.nickCooldowns[hitZone] <= 0) {
    state.nickCooldowns[hitZone] = NICK_COOLDOWN_SEC;
    state.cleanCutProgress = 0;
    state.nicksCount++;
    events.nickZone = hitZone;
    // Physical pain immediately snaps the customer out of any distraction!
    state.distraction = null;

    const baseDamage = state.activeTool === 'razor' ? 28 : state.activeTool === 'clippers' ? 18 : 10;
    const damage = Math.round(baseDamage * state.customer.irritability);

    state.nickMarks.push({
      zone: hitZone,
      x: b2.x,
      y: b2.y,
      angle: (Math.random() - 0.5) * 0.9,
    });
    if (state.nickMarks.length > 12) state.nickMarks.shift();

    // Red ouch burst sparks
    const wPos = headLocalToWorld(state, b2);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      state.sparks.push({
        x: wPos.x,
        y: wPos.y,
        vx: Math.cos(a) * (80 + Math.random() * 60),
        vy: Math.sin(a) * (80 + Math.random() * 60) - 30,
        color: i % 2 === 0 ? '#ff2a4b' : '#ffe066',
        size: 6.5,
        life: 0,
        maxLife: 0.42,
      });
    }

    state.screenShake = Math.max(state.screenShake, 10);
    setCallout(state, pickRandom(NICK_SHOUTS[hitZone]), 'danger', 1.25);
    addAnger(state, damage, events);
  }
}

export function handlePointerDown(state: GameState, worldPos: Vec2): GameEvents {
  const events = emptyEvents();
  if (state.phase !== 'playing') return events;
  state.pointerDown = true;
  state.pointerWorld = { ...worldPos };
  const local = worldToHeadLocal(state, worldPos);
  state.prevPointerLocal = local;
  // Tiny micro-segment so tapping directly with clippers/razor cuts immediately
  applyStrokeAndHazards(
    state,
    { x: local.x - 1.5, y: local.y - 1.5 },
    { x: local.x + 1.5, y: local.y + 1.5 },
    events
  );
  return events;
}

export function handlePointerMove(state: GameState, worldPos: Vec2): GameEvents {
  const events = emptyEvents();
  state.pointerWorld = { ...worldPos };
  if (!state.pointerDown || state.phase !== 'playing') return events;

  const local = worldToHeadLocal(state, worldPos);
  const prev = state.prevPointerLocal ?? local;
  if (Math.hypot(local.x - prev.x, local.y - prev.y) >= 1.5) {
    applyStrokeAndHazards(state, prev, local, events);
    state.prevPointerLocal = local;
  }
  return events;
}

export function handlePointerUp(state: GameState): void {
  state.pointerDown = false;
  state.prevPointerLocal = null;
}

function finalizeReveal(state: GameState, isBuzzer: boolean, events: GameEvents): void {
  state.phase = 'reveal';
  state.pointerDown = false;
  state.prevPointerLocal = null;

  const breakdown = evaluateHairMatch(state.strands, state.nicksCount);
  const passed = breakdown.matchScore >= state.passThreshold;
  events.revealPassed = passed;

  let stars: 0 | 1 | 2 | 3 = 0;
  let tipEarned = 0;
  let speedBonus = 0;
  let banner = 'DISASTER!';
  let quote = '"What did you DO to my head?!"';

  if (passed) {
    state.servedCount++;
    state.scoreSum += breakdown.matchScore;
    state.streak++;
    state.bestStreak = Math.max(state.bestStreak, state.streak);

    speedBonus = isBuzzer ? 0 : Math.floor(state.timeRemaining * 1.1);
    if (breakdown.matchScore >= 90) {
      stars = 3;
      tipEarned = 32 + speedBonus + (state.customer.isVip ? 15 : 0);
      banner = 'MASTER BARBER!';
      quote = '"OH!! Look at that crisp silhouette! Legend!"';
    } else if (breakdown.matchScore >= 78) {
      stars = 2;
      tipEarned = 20 + speedBonus + (state.customer.isVip ? 8 : 0);
      banner = 'SHARP CUT!';
      quote = '"Clean work! I can walk outside in public!"';
    } else {
      stars = 1;
      tipEarned = 10 + Math.floor(speedBonus * 0.5);
      banner = isBuzzer ? 'BEAT THE BUZZER!' : 'CLOSE ENOUGH...';
      quote = '"Uhh... it\'ll grow back, right? Here\'s a tip."';
    }
    state.totalTips += tipEarned;
    if (state.totalTips > state.bestShiftTips) {
      state.bestShiftTips = state.totalTips;
    }
  } else {
    state.strikes = Math.min(state.maxStrikes, state.strikes + 1);
    state.streak = 0;
    banner = isBuzzer ? "TIME'S UP — DISASTER!" : 'DISASTER!';
    quote = '"This looks NOTHING like the picture! I\'m out!"';
  }

  const evaluation: RoundEvaluation = {
    matchScore: breakdown.matchScore,
    excessPenalty: breakdown.excessPenalty,
    overcutPenalty: breakdown.overcutPenalty,
    nickPenalty: breakdown.nickPenalty,
    stars,
    passed,
    walkoutReason: passed ? 'none' : 'badCut',
    tipEarned,
    speedBonus,
    banner,
    quote,
  };
  state.lastEvaluation = evaluation;
}

export function finishCustomerEarly(state: GameState): GameEvents {
  const events = emptyEvents();
  if (state.phase !== 'playing') return events;
  finalizeReveal(state, false, events);
  return events;
}

export function nextCustomer(state: GameState): void {
  if (state.strikes >= state.maxStrikes) {
    state.phase = 'gameover';
    return;
  }
  setupCustomerRound(state, state.customerIndex + 1);
}

function startNextHazard(state: GameState, events: GameEvents): void {
  const dir: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
  let type: HazardType = 'sneeze';
  const r = Math.random();
  if (state.anger >= 55 && r < 0.35) {
    type = 'shudder';
  } else if (r < 0.62) {
    type = 'sneeze';
  } else {
    type = 'headTilt';
  }

  const telegraphDuration = type === 'shudder' ? 0.65 : type === 'sneeze' ? 1.1 : 1.0;
  const callout =
    type === 'sneeze'
      ? 'AH... AH... SNEEZE!!'
      : type === 'headTilt'
        ? dir < 0
          ? '← OOH, A TEXT!'
          : 'OOH, A TEXT! →'
        : 'GRRR... WATCH IT!!';

  state.hazard = {
    type,
    stage: 'telegraph',
    timer: telegraphDuration,
    duration: telegraphDuration,
    direction: dir,
    callout,
  };
  events.hazardTelegraph = type;
  setCallout(state, callout, type === 'sneeze' ? 'danger' : 'warn', telegraphDuration + 0.35);
}

function stepHazard(state: GameState, dt: number, events: GameEvents): void {
  const h = state.hazard;

  if (h.stage === 'none') {
    state.nextHazardIn -= dt * (1 + (state.anger / 100) * 0.75);
    if (state.nextHazardIn <= 0) {
      startNextHazard(state, events);
    } else {
      // Gentle idle breathing + angry micro-tremor
      const tremor = state.anger >= 65 ? Math.sin(state.timeRemaining * 42) * ((state.anger - 60) * 0.08) : 0;
      state.headOffsetX = tremor;
      state.headOffsetY = Math.sin(state.timeRemaining * 2.4) * 1.5;
      state.headRotation = tremor * 0.004;
    }
    return;
  }

  h.timer -= dt;
  const progress = 1 - Math.max(0, h.timer / Math.max(0.001, h.duration));

  if (h.stage === 'telegraph') {
    if (h.type === 'sneeze') {
      // Pull head slightly up/back during inhale
      state.headOffsetX = Math.sin(progress * 24) * 2;
      state.headOffsetY = -10 * progress;
      state.headRotation = -h.direction * 0.07 * progress;
    } else if (h.type === 'headTilt') {
      state.headOffsetX = h.direction * 4 * progress;
      state.headOffsetY = 0;
      state.headRotation = h.direction * 0.04 * progress;
    } else {
      state.headOffsetX = Math.sin(progress * 36) * 4;
      state.headOffsetY = 0;
      state.headRotation = Math.sin(progress * 36) * 0.03;
    }

    if (h.timer <= 0) {
      h.stage = 'active';
      h.duration = h.type === 'sneeze' ? 0.34 : h.type === 'headTilt' ? 1.3 : 0.45;
      h.timer = h.duration;
      events.hazardTriggered = h.type;
      if (h.type === 'sneeze') {
        setCallout(state, 'ACHOOOO!!', 'danger', 0.8);
        state.screenShake = Math.max(state.screenShake, 7);
      }
    }
  } else if (h.stage === 'active') {
    if (h.type === 'sneeze') {
      const snap = Math.sin(progress * Math.PI);
      state.headOffsetX = h.direction * 22 * snap;
      state.headOffsetY = 26 * snap;
      state.headRotation = h.direction * 0.22 * snap;
    } else if (h.type === 'headTilt') {
      // Ease into tilt and hold briefly
      const ease = Math.min(1, progress * 3.5);
      state.headOffsetX = h.direction * 26 * ease;
      state.headOffsetY = 8 * ease;
      state.headRotation = h.direction * 0.24 * ease;
    } else {
      const shake = Math.sin(progress * Math.PI * 6);
      state.headOffsetX = shake * 16;
      state.headOffsetY = 2;
      state.headRotation = shake * 0.14;
    }

    if (h.timer <= 0) {
      h.stage = 'recover';
      h.duration = 0.4;
      h.timer = h.duration;
    }
  } else if (h.stage === 'recover') {
    const k = Math.max(0, 1 - progress);
    state.headOffsetX *= k;
    state.headOffsetY *= k;
    state.headRotation *= k;

    if (h.timer <= 0) {
      state.headOffsetX = 0;
      state.headOffsetY = 0;
      state.headRotation = 0;
      state.hazard = emptyHazard();
      const baseGap = Math.max(2.4, 5.6 - state.customerIndex * 0.3);
      state.nextHazardIn = baseGap + Math.random() * 2.2;
    }
  }
}

export function stepGame(state: GameState, rawDt: number): GameEvents {
  const totalDt = Math.min(2.0, Math.max(0, rawDt));
  const merged = emptyEvents();
  if (totalDt <= 0) return merged;

  let remaining = totalDt;
  while (remaining > 0) {
    const dt = Math.min(0.05, remaining);
    remaining -= dt;
    const ev = stepGameSubstep(state, dt);
    merged.cutSnips += ev.cutSnips;
    merged.growSprayed += ev.growSprayed;
    merged.overcutTriggered = merged.overcutTriggered || ev.overcutTriggered;
    merged.razorSnagTriggered = merged.razorSnagTriggered || ev.razorSnagTriggered;
    merged.faintTriggered = merged.faintTriggered || ev.faintTriggered;
    merged.faintRecovered = merged.faintRecovered || ev.faintRecovered;
    merged.timeBonusSec += ev.timeBonusSec;
    if (ev.nickZone) merged.nickZone = ev.nickZone;
    if (ev.hazardTelegraph) merged.hazardTelegraph = ev.hazardTelegraph;
    if (ev.hazardTriggered) merged.hazardTriggered = ev.hazardTriggered;
    if (ev.distractionTriggered) merged.distractionTriggered = ev.distractionTriggered;
    merged.walkoutTriggered = merged.walkoutTriggered || ev.walkoutTriggered;
    merged.urgentTick = merged.urgentTick || ev.urgentTick;
    if (ev.revealPassed !== null) merged.revealPassed = ev.revealPassed;
  }
  return merged;
}

function stepGameSubstep(state: GameState, dt: number): GameEvents {
  const events = emptyEvents();

  // Decay visual flashes, shakes & cooldowns
  state.screenShake = Math.max(0, state.screenShake - dt * 32);
  state.angerFlash = Math.max(0, state.angerFlash - dt * 2.4);
  state.timeBonusFlash = Math.max(0, state.timeBonusFlash - dt * 1.4);
  state.razorSnagCooldown = Math.max(0, state.razorSnagCooldown - dt);
  state.shockAccumulator = Math.max(0, state.shockAccumulator - dt * 0.35);

  if (state.callout) {
    state.callout.remaining -= dt;
    if (state.callout.remaining <= 0) state.callout = null;
  }

  if (state.distraction) {
    state.distraction.remaining -= dt;
    if (state.distraction.remaining <= 0) {
      state.distraction = null;
      if (state.phase === 'playing' && state.baldRatio > 0.7 && state.haircut.id !== 'bald') {
        setCallout(state, 'WAIT... WHY IS MY HEAD COLD?!', 'warn', 1.6);
      }
    }
  }

  for (const k of ['leftEar', 'rightEar', 'face', 'neck'] as NickZoneId[]) {
    state.nickCooldowns[k] = Math.max(0, state.nickCooldowns[k] - dt);
  }

  if (state.phase === 'walkout') {
    state.walkoutTimer -= dt;
    // Customer storms off to the right while fuming
    const progress = 1 - Math.max(0, state.walkoutTimer / WALKOUT_ANIM_SEC);
    state.headOffsetX = Math.pow(progress, 2) * 340;
    state.headOffsetY = -Math.abs(Math.sin(progress * Math.PI * 5)) * 18;
    state.headRotation = progress * 0.25;
    stepHairPhysics(state.strands, state.clippings, state.sparks, dt, 400, 2);

    if (state.walkoutTimer <= 0) {
      state.phase = 'reveal';
      events.revealPassed = false;
    }
    return events;
  }

  if (state.phase !== 'playing') {
    stepHairPhysics(state.strands, state.clippings, state.sparks, dt, 0, 0);
    return events;
  }

  // Save previous head transform for inertial physics & stationary-finger hazard cutting
  state.prevHeadOffsetX = state.headOffsetX;
  state.prevHeadOffsetY = state.headOffsetY;
  state.prevHeadRotation = state.headRotation;

  // 1. Tick countdown timer
  state.timeRemaining = Math.max(0, state.timeRemaining - dt);
  const wholeSec = Math.ceil(state.timeRemaining);
  if (wholeSec < state.lastWholeSecond) {
    state.lastWholeSecond = wholeSec;
    if (wholeSec <= 5 && wholeSec > 0) {
      events.urgentTick = true;
    }
  }

  if (state.timeRemaining <= 0) {
    if (state.anger >= 75) {
      triggerWalkout(state, 'timeAndAnger', events);
    } else {
      finalizeReveal(state, true, events);
    }
    return events;
  }

  // 2. Step either fainting head-droop physics OR telegraphed customer hazards
  if (state.faint.active) {
    state.faint.proppedTimer = Math.max(0, state.faint.proppedTimer - dt);
    if (!state.headProppedByTouch && state.faint.proppedTimer <= 0) {
      state.faint.droopAmount = Math.min(1, state.faint.droopAmount + dt * 0.9);
    }
    // Apply dramatic forward slump (+Y) or backward head-drop (-Y) + tilt!
    const d = state.faint.droopAmount;
    const dir = state.faint.droopDir;
    state.headOffsetX = Math.sin(state.timeRemaining * 4) * 3 * d;
    state.headOffsetY = (dir > 0 ? 46 : -38) * d;
    state.headRotation = dir * 0.34 * d;
  } else {
    stepHazard(state, dt, events);
  }

  // 3. If finger is held down while head lurches, slice / nick under the stationary blade!
  if (state.pointerDown && state.pointerWorld) {
    const newLocal = worldToHeadLocal(state, state.pointerWorld);
    const prevLocal = state.prevPointerLocal ?? newLocal;
    if (Math.hypot(newLocal.x - prevLocal.x, newLocal.y - prevLocal.y) >= 1.5) {
      applyStrokeAndHazards(state, prevLocal, newLocal, events);
      state.prevPointerLocal = newLocal;
    }
  }

  // 4. Step hair sway & falling clippings
  const headAccelX = dt > 0 ? (state.headOffsetX - state.prevHeadOffsetX) / dt : 0;
  const headRotVel = dt > 0 ? (state.headRotation - state.prevHeadRotation) / dt : 0;
  stepHairPhysics(state.strands, state.clippings, state.sparks, dt, headAccelX, headRotVel);

  return events;
}
