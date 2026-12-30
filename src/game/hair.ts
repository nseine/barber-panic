import {
  BladeDir,
  BrushSize,
  CutResult,
  CutSpark,
  HairClipping,
  HaircutSpec,
  HairStrand,
  HEAD_RX,
  HEAD_RY,
  OVERCUT_TOLERANCE,
  ToolId,
  Vec2,
} from './types';

export interface StrokeOptions {
  brushSize?: BrushSize;
  bladeDir?: BladeDir;
}

export function getBrushSizeMultiplier(size: BrushSize): number {
  return size === 'S' ? 0.55 : size === 'L' ? 1.55 : 1.0;
}

/**
 * Computes the directional active blade edge offset in head-local/world pixels.
 * 'nw' points up-left (-0.707, -0.707); 'ne' points up-right (+0.707, -0.707).
 */
export function getBladeEdgeOffset(tool: ToolId, bladeDir: BladeDir, brushSize: BrushSize): Vec2 {
  const baseReach = tool === 'razor' ? 14 : tool === 'clippers' ? 12 : 10;
  const reach = baseReach * (brushSize === 'S' ? 0.8 : brushSize === 'L' ? 1.2 : 1.0);
  const dx = bladeDir === 'nw' ? -0.7071 : 0.7071;
  const dy = -0.7071;
  return { x: dx * reach, y: dy * reach };
}

export function computeBaldRatio(strands: HairStrand[]): number {
  if (strands.length === 0) return 0;
  let bare = 0;
  for (const s of strands) {
    if (s.length <= 0.03) bare++;
  }
  return bare / strands.length;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function deterministicNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Generates ~196 lush, layered strands anchored around the head in head-local coordinates.
 */
export function createStrandsForHaircut(haircut: HaircutSpec): HairStrand[] {
  const strands: HairStrand[] = [];
  let id = 0;

  const pushStrand = (
    layer: HairStrand['layer'],
    zone: number,
    rootX: number,
    rootY: number,
    baseAngle: number,
    maxPx: number,
    thickness: number
  ) => {
    const n1 = deterministicNoise(id * 3 + 1);
    const n2 = deterministicNoise(id * 3 + 2);
    const targetLength = clamp(
      haircut.targetForStrand(layer, zone, rootX, rootY, maxPx, baseAngle),
      0,
      1
    );

    strands.push({
      id: id++,
      layer,
      zone,
      rootX,
      rootY,
      baseAngle,
      maxPx,
      length: 0.93 + n1 * 0.07,
      targetLength,
      thickness,
      curl: (n2 - 0.5) * 0.34,
      shade: Math.round((n1 - 0.5) * 24),
      swayAngle: 0,
      swayVel: 0,
      penalizedDeficit: 0,
    });
  };

  // 1. Back / lower curtain (behind ears & neck — drives Mullet & Bob!)
  const backCount = 36;
  for (let i = 0; i < backCount; i++) {
    const zone = i / (backCount - 1); // 0 = left, 1 = right
    const spread = (zone - 0.5) * 2; // -1 .. +1
    const rootX = spread * 74;
    const rootY = 26 + (1 - Math.abs(spread)) * 22;
    const baseAngle = Math.PI / 2 + spread * 0.24;
    const maxPx = 94 - Math.abs(spread) * 8;
    pushStrand('back', zone, rootX, rootY, baseAngle, maxPx, 13.5);
  }

  // 2. Left Side / Temple (zone 0 = top-left temple, 1 = low sideburn near ear)
  const sideCount = 34;
  for (let i = 0; i < sideCount; i++) {
    const zone = i / (sideCount - 1);
    const theta = Math.PI * (1.28 - zone * 0.36);
    const rootX = Math.cos(theta) * (HEAD_RX - 6);
    const rootY = Math.sin(theta) * (HEAD_RY - 8);
    // Natural downward-draping side hair (less porcupine, more lush locks!)
    const baseAngle = Math.PI * (0.76 - zone * 0.16);
    const maxPx = 78 - zone * 10;
    pushStrand('leftSide', zone, rootX, rootY, baseAngle, maxPx, 13);
  }

  // 3. Right Side / Temple (mirror of leftSide)
  for (let i = 0; i < sideCount; i++) {
    const zone = i / (sideCount - 1);
    const theta = Math.PI * (-0.28 + zone * 0.36);
    const rootX = Math.cos(theta) * (HEAD_RX - 6);
    const rootY = Math.sin(theta) * (HEAD_RY - 8);
    const baseAngle = Math.PI * (0.24 + zone * 0.16);
    const maxPx = 78 - zone * 10;
    pushStrand('rightSide', zone, rootX, rootY, baseAngle, maxPx, 13);
  }

  // 4. Crown / Top Dome (zone 0 = left edge, 0.5 = apex, 1 = right edge)
  const crownCount = 58;
  for (let i = 0; i < crownCount; i++) {
    const zone = i / (crownCount - 1);
    const rowOffset = (i % 2) * 7 - 2;
    const theta = Math.PI * (1.2 + zone * 0.6); // wider coverage over top-sides
    const rootX = Math.cos(theta) * (HEAD_RX - 7);
    const rootY = Math.sin(theta) * (HEAD_RY - 10) + rowOffset;
    const baseAngle = theta + (deterministicNoise(i + 91) - 0.5) * 0.08;
    const maxPx = 92;
    pushStrand('crown', zone, rootX, rootY, baseAngle, maxPx, 14);
  }

  // 5. Front Bangs (anchored right into the upper scalp crown so there is ZERO bald headband gap!)
  const bangsCount = 38;
  for (let i = 0; i < bangsCount; i++) {
    const zone = i / (bangsCount - 1);
    const spread = (zone - 0.5) * 2; // -1 .. +1
    const rootX = spread * 64;
    const rootY = -82 + spread * spread * 24;
    const baseAngle = Math.PI / 2 - spread * 0.15;
    const maxPx = 82;
    pushStrand('bangs', zone, rootX, rootY, baseAngle, maxPx, 12.5);
  }

  return strands;
}

export function getStrandTip(strand: HairStrand, lengthOverride?: number): Vec2 {
  const len = (lengthOverride ?? strand.length) * strand.maxPx;
  const angle = strand.baseAngle + strand.swayAngle;
  return {
    x: strand.rootX + Math.cos(angle) * len,
    y: strand.rootY + Math.sin(angle) * len,
  };
}

/**
 * Computes closest point parameters (u on segment AB, v on segment CD) and squared distance.
 */
function closestSegments(a: Vec2, b: Vec2, c: Vec2, d: Vec2): { u: number; v: number; distSq: number } {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const vx = d.x - c.x;
  const vy = d.y - c.y;
  const wx = a.x - c.x;
  const wy = a.y - c.y;

  const aa = ux * ux + uy * uy;
  const bb = ux * vx + uy * vy;
  const cc = vx * vx + vy * vy;
  const dd = ux * wx + uy * wy;
  const ee = vx * wx + vy * wy;
  const denom = aa * cc - bb * bb;

  let sc: number;
  let tc: number;

  if (denom < 1e-6) {
    sc = 0;
    tc = cc > 1e-6 ? clamp(ee / cc, 0, 1) : 0;
  } else {
    sc = clamp((bb * ee - cc * dd) / denom, 0, 1);
    tc = (aa * ee - bb * dd) / denom;
    if (tc < 0) {
      tc = 0;
      sc = aa > 1e-6 ? clamp(-dd / aa, 0, 1) : 0;
    } else if (tc > 1) {
      tc = 1;
      sc = aa > 1e-6 ? clamp((bb - dd) / aa, 0, 1) : 0;
    }
  }

  const dx = a.x + sc * ux - (c.x + tc * vx);
  const dy = a.y + sc * uy - (c.y + tc * vy);
  return { u: sc, v: tc, distSq: dx * dx + dy * dy };
}

/**
 * Applies a single tool swipe segment (p1 -> p2 in head-local coordinates) across all strands.
 */
export function applyToolStroke(
  strands: HairStrand[],
  tool: ToolId,
  p1: Vec2,
  p2: Vec2,
  hairColor: string,
  irritability: number,
  worldTransform?: (local: Vec2) => Vec2,
  options?: StrokeOptions
): CutResult {
  const newClippings: HairClipping[] = [];
  const sparks: CutSpark[] = [];
  let strandsCut = 0;
  let overcutCount = 0;
  let cleanCutCount = 0;
  let overcutAngerDelta = 0;

  const brushSize: BrushSize = options?.brushSize ?? 'M';
  const sizeMult = getBrushSizeMultiplier(brushSize);

  const swipeDx = p2.x - p1.x;
  const swipeDy = p2.y - p1.y;

  const baseRadius = tool === 'clippers' ? 28 : tool === 'razor' ? 19 : 11;
  const hitRadius = baseRadius * sizeMult;
  const hitRadiusSq = hitRadius * hitRadius;
  const rustleRadiusSq = Math.max(44, hitRadius * 1.9) ** 2;
  const minFloor = tool === 'razor' ? 0 : tool === 'clippers' ? 0.08 : 0.14;
  // Scissors are calm precision shaping tools (0.45x overcut anger vs clippers/razor)
  const toolAngerFactor = tool === 'scissors' ? 0.45 : tool === 'razor' ? 1.15 : 1.0;

  for (const s of strands) {
    if (s.length <= minFloor + 0.005) continue;

    const root: Vec2 = { x: s.rootX, y: s.rootY };
    const tip = getStrandTip(s);
    const { v, distSq } = closestSegments(p1, p2, root, tip);

    // Subtle rustle when tool passes nearby
    if (distSq < rustleRadiusSq) {
      const impulse = clamp((swipeDx * -Math.sin(s.baseAngle) + swipeDy * Math.cos(s.baseAngle)) * 0.04, -3.5, 3.5);
      s.swayVel = clamp(s.swayVel + impulse, -8, 8);
    }

    if (distSq > hitRadiusSq) continue;

    let newLen = s.length;
    if (tool === 'scissors') {
      // Exact slice where swipe crosses the strand!
      newLen = clamp(v * s.length, minFloor, s.length);
    } else if (tool === 'clippers') {
      // Wide buzz: snaps aggressively to stubble near root/lower half, otherwise buzzes below contact
      newLen = v < 0.45 ? minFloor : clamp(v * s.length - 0.12, minFloor, s.length);
    } else {
      // Razor: shaves clean all the way down to glossy bare skin (0.00)
      newLen = v < 0.65 || brushSize === 'L' ? 0 : clamp(v * s.length - 0.22, 0, s.length);
    }

    const cutAmount = s.length - newLen;
    if (cutAmount < 0.02) continue;

    const oldLen = s.length;
    s.length = newLen;
    strandsCut++;

    // Kick strand with snip impulse
    s.swayVel = clamp(s.swayVel + (swipeDx >= 0 ? 2.4 : -2.4), -10, 10);

    // Check over-cut mistake vs clean trim
    const allowedMin = Math.max(0, s.targetLength - OVERCUT_TOLERANCE);
    let wasOvercut = false;
    if (newLen < allowedMin) {
      const totalDeficit = allowedMin - newLen;
      const incremental = Math.max(0, totalDeficit - s.penalizedDeficit);
      if (incremental > 0.01) {
        s.penalizedDeficit = Math.max(s.penalizedDeficit, totalDeficit);
        overcutAngerDelta += incremental * 4.8 * irritability * toolAngerFactor;
        overcutCount++;
        wasOvercut = true;
      }
    } else if (oldLen > s.targetLength + OVERCUT_TOLERANCE) {
      cleanCutCount++;
    }

    // Spawn sleek severed hair snippet particle
    const cutPointLocal = getStrandTip(s, newLen + cutAmount * 0.45);
    const cutWorld = worldTransform ? worldTransform(cutPointLocal) : cutPointLocal;
    newClippings.push({
      x: cutWorld.x,
      y: cutWorld.y,
      vx: clamp(swipeDx * 4.2, -160, 160) + (Math.random() - 0.5) * 85,
      vy: clamp(swipeDy * 2.5, -110, 40) - 25 - Math.random() * 45,
      angle: s.baseAngle + s.swayAngle,
      vAngle: (Math.random() - 0.5) * 14,
      lengthPx: clamp(cutAmount * s.maxPx * 0.42, 7, 22),
      thickness: 2.6 + Math.random() * 1.4,
      color: hairColor,
      alpha: 0.9,
      life: 0,
    });

    if (sparks.length < 14) {
      sparks.push({
        x: cutWorld.x,
        y: cutWorld.y,
        vx: (Math.random() - 0.5) * 120,
        vy: -30 - Math.random() * 90,
        color: wasOvercut ? '#ff3b4d' : '#fff3b0',
        size: wasOvercut ? 6 : 3.8,
        life: 0,
        maxLife: wasOvercut ? 0.34 : 0.22,
      });
    }
  }

  return {
    strandsCut,
    overcutCount,
    overcutAngerDelta,
    cleanCutCount,
    newClippings,
    sparks,
  };
}

/**
 * Updates strand spring sway and falling clippings physics.
 */
export function stepHairPhysics(
  strands: HairStrand[],
  clippings: HairClipping[],
  sparks: CutSpark[],
  dt: number,
  headAccelX: number,
  headRotVel: number
): void {
  const stiffness = 62;
  const damping = 9.5;
  const inertiaKick = clamp(-headAccelX * 0.0022 - headRotVel * 0.32, -5.5, 5.5);

  for (const s of strands) {
    const accel = -stiffness * s.swayAngle - damping * s.swayVel + inertiaKick;
    s.swayVel += accel * dt;
    s.swayAngle = clamp(s.swayAngle + s.swayVel * dt, -0.55, 0.55);
  }

  for (let i = clippings.length - 1; i >= 0; i--) {
    const c = clippings[i];
    c.life += dt;
    c.vy += 520 * dt; // gravity
    c.vx *= Math.max(0, 1 - 1.5 * dt);
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.angle += c.vAngle * dt;
    c.alpha = clamp(1 - (c.life - 0.7) / 0.55, 0, 1);
    if (c.life > 1.25 || c.y > 760) {
      clippings.splice(i, 1);
    }
  }

  for (let i = sparks.length - 1; i >= 0; i--) {
    const sp = sparks[i];
    sp.life += dt;
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.vy += 260 * dt;
    if (sp.life >= sp.maxLife) {
      sparks.splice(i, 1);
    }
  }
}

export interface HairMatchBreakdown {
  matchScore: number;
  excessPenalty: number;
  overcutPenalty: number;
  nickPenalty: number;
}

/**
 * Scores how closely the current strands match their haircut targets.
 * Over-cuts (cutting shorter than target) are penalized 1.4x heavier than leftover excess hair.
 */
export function evaluateHairMatch(strands: HairStrand[], nicksCount: number): HairMatchBreakdown {
  if (strands.length === 0) {
    return { matchScore: 100, excessPenalty: 0, overcutPenalty: 0, nickPenalty: 0 };
  }

  let excessSum = 0;
  let overcutSum = 0;

  for (const s of strands) {
    const diff = s.length - s.targetLength;
    if (diff > OVERCUT_TOLERANCE) {
      excessSum += diff - OVERCUT_TOLERANCE;
    } else if (diff < -OVERCUT_TOLERANCE) {
      overcutSum += -diff - OVERCUT_TOLERANCE;
    }
  }

  const avgExcess = excessSum / strands.length;
  const avgOvercut = overcutSum / strands.length;

  // Scale so leaving an entire cut untouched scores ~20-45%, while accurate cuts score 85-100%
  const excessPenalty = Math.round(avgExcess * 155);
  const overcutPenalty = Math.round(avgOvercut * 220);
  const nickPenalty = Math.min(16, nicksCount * 4);

  const matchScore = clamp(Math.round(100 - excessPenalty - overcutPenalty - nickPenalty), 0, 100);
  return { matchScore, excessPenalty, overcutPenalty, nickPenalty };
}
