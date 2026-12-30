export type ToolId = 'clippers' | 'scissors' | 'razor' | 'growSpray';

export type DistractionType = 'hotTowel' | 'powderCloud' | 'magazine';

export interface ActiveDistraction {
  type: DistractionType;
  remaining: number;
  duration: number;
  quote: string;
}

export interface FaintState {
  active: boolean;
  /** -1 = head drooped backward/up, +1 = head slumped forward/down */
  droopDir: -1 | 1;
  /** 0 = upright (propped!), 1 = fully drooped/slumped */
  droopAmount: number;
  /** How much target hair needs to be regrown/stabilized to wake them up */
  recoveryNeeded: number;
  recoveryProgress: number;
  /** Temporary upright hold timer when pushed/pulled back */
  proppedTimer: number;
}

export type HairLayer = 'back' | 'leftSide' | 'rightSide' | 'crown' | 'bangs';

export type GamePhase = 'title' | 'intro' | 'playing' | 'walkout' | 'reveal' | 'gameover';

export type HazardType = 'sneeze' | 'headTilt' | 'shudder';

export type HazardStage = 'none' | 'telegraph' | 'active' | 'recover';

export type NickZoneId = 'leftEar' | 'rightEar' | 'face' | 'neck';

export interface Vec2 {
  x: number;
  y: number;
}

export interface HairStrand {
  id: number;
  layer: HairLayer;
  /** 0..1 position along this layer for parametric haircut profiles */
  zone: number;
  /** Root anchor in head-local coordinates */
  rootX: number;
  rootY: number;
  /** Natural growth / drape angle in radians */
  baseAngle: number;
  /** Full overgrown length in world pixels */
  maxPx: number;
  /** Current normalized length (0 = bare skin, 1 = full shaggy) */
  length: number;
  /** Target normalized length for the active haircut (0..1) */
  targetLength: number;
  /** Visual thickness in world px */
  thickness: number;
  /** Slight organic curve bend (-0.3..0.3) */
  curl: number;
  /** Per-strand shade variation (-14..14) */
  shade: number;
  /** Spring physics angular offset (radians) */
  swayAngle: number;
  /** Spring angular velocity (rad/s) */
  swayVel: number;
  /** Cumulative over-cut deficit already penalized in anger */
  penalizedDeficit: number;
}

export interface HairClipping {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  lengthPx: number;
  thickness: number;
  color: string;
  alpha: number;
  life: number;
}

export interface CutSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export interface NickMark {
  zone: NickZoneId;
  x: number;
  y: number;
  angle: number;
}

export interface SpeechCallout {
  text: string;
  tone: 'info' | 'warn' | 'danger' | 'happy';
  remaining: number;
  duration: number;
}

export interface HaircutSpec {
  id: string;
  name: string;
  shortName: string;
  promptQuote: string;
  tipText: string;
  baseTimeSec: number;
  basePassScore: number;
  targetForStrand: (layer: HairLayer, zone: number, rootX: number, rootY: number, maxPx: number, baseAngle: number) => number;
}

export interface CustomerAppearance {
  name: string;
  skinColor: string;
  skinShadow: string;
  earInnerColor: string;
  hairColor: string;
  hairHighlight: string;
  hairShadow: string;
  capePrimary: string;
  capeStripe: string;
  eyebrowStyle: 'thick' | 'arched' | 'bushy' | 'sharp';
  hasFreckles: boolean;
  glassesStyle: 'none' | 'round' | 'shades';
  irritability: number; // multiplier on anger gain (0.9 .. 1.45)
  isVip: boolean;
}

export interface ActiveHazard {
  type: HazardType;
  stage: HazardStage;
  timer: number;
  duration: number;
  direction: -1 | 1;
  callout: string;
}

export interface CutResult {
  strandsCut: number;
  strandsGrown: number;
  overcutCount: number;
  overcutAngerDelta: number;
  overcutShockDelta: number;
  razorSnagCount: number;
  cleanCutCount: number;
  newClippings: HairClipping[];
  sparks: CutSpark[];
}

export interface RoundEvaluation {
  matchScore: number; // 0..100
  excessPenalty: number;
  overcutPenalty: number;
  nickPenalty: number;
  stars: 0 | 1 | 2 | 3;
  passed: boolean;
  walkoutReason: 'none' | 'anger' | 'badCut' | 'timeAndAnger';
  tipEarned: number;
  speedBonus: number;
  banner: string;
  quote: string;
}

export interface GameEvents {
  cutSnips: number;
  growSprayed: number;
  overcutTriggered: boolean;
  razorSnagTriggered: boolean;
  faintTriggered: boolean;
  faintRecovered: boolean;
  timeBonusSec: number;
  nickZone: NickZoneId | null;
  hazardTelegraph: HazardType | null;
  hazardTriggered: HazardType | null;
  distractionTriggered: DistractionType | null;
  walkoutTriggered: boolean;
  urgentTick: boolean;
  revealPassed: boolean | null;
}

export interface GameState {
  phase: GamePhase;
  customerIndex: number; // 1-based
  strikes: number;
  maxStrikes: number;
  totalTips: number;
  servedCount: number;
  scoreSum: number;
  streak: number;
  bestStreak: number;
  bestShiftTips: number;

  haircut: HaircutSpec;
  customer: CustomerAppearance;
  strands: HairStrand[];
  clippings: HairClipping[];
  sparks: CutSpark[];
  nickMarks: NickMark[];

  activeTool: ToolId;
  /** Continuous directional blade angle in radians (default -3*PI/4 = NW, -PI/4 = NE) */
  bladeAngle: number;
  /** Continuous brush head scale from 0.55 (fine) to 1.75 (wide) via pinch gesture */
  brushScale: number;
  zoomed: boolean;
  stallsRemaining: number;
  distraction: ActiveDistraction | null;
  baldRatio: number; // 0..1 fraction of strands shaved to bare skin

  /** Shock & Faint head-droop + Grow Spray rescue state */
  shockAccumulator: number;
  faint: FaintState;
  headProppedByTouch: boolean;

  /** Clean-cut streak for arcade time replenishment */
  cleanCutProgress: number;
  timeBonusFlash: number;
  lastTimeBonusText: string;
  razorSnagCooldown: number;

  timeRemaining: number;
  timeLimit: number;
  passThreshold: number;
  anger: number; // 0..100
  nicksCount: number;
  nickCooldowns: Record<NickZoneId, number>;

  /** Head dynamic motion in world coordinates */
  headOffsetX: number;
  headOffsetY: number;
  headRotation: number;
  prevHeadOffsetX: number;
  prevHeadOffsetY: number;
  prevHeadRotation: number;

  /** Pointer state in world coordinates */
  pointerDown: boolean;
  pointerWorld: Vec2 | null;
  prevPointerLocal: Vec2 | null;

  /** Hazard scheduler */
  hazard: ActiveHazard;
  nextHazardIn: number;

  /** Visual polish state */
  screenShake: number;
  angerFlash: number;
  callout: SpeechCallout | null;
  walkoutTimer: number;
  introTimer: number;
  lastWholeSecond: number;

  /** Latest reveal evaluation */
  lastEvaluation: RoundEvaluation | null;
}

export const WORLD_W = 390;
export const WORLD_H = 700;
export const HEAD_CX = 195;
export const HEAD_CY = 372;
export const HEAD_RX = 76;
export const HEAD_RY = 94;

export const OVERCUT_TOLERANCE = 0.13;
export const MAX_STRIKES = 3;
