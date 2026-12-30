import { describe, expect, it } from 'vitest';
import { getHaircutById, HAIRCUTS } from '../src/game/haircuts';
import {
  applyToolStroke,
  createStrandsForHaircut,
  evaluateHairMatch,
  getStrandTip,
} from '../src/game/hair';

describe('hair strand generation and cutting mechanics', () => {
  it('generates dense layered strands covering all five hair layers', () => {
    const mohawk = getHaircutById('mohawk');
    const strands = createStrandsForHaircut(mohawk);

    expect(strands.length).toBeGreaterThanOrEqual(150);
    const layers = new Set(strands.map((s) => s.layer));
    expect(layers).toEqual(new Set(['back', 'leftSide', 'rightSide', 'crown', 'bangs']));

    // Mohawk should require bare/short sides and tall center crown
    const leftSideAvg =
      strands.filter((s) => s.layer === 'leftSide').reduce((a, s) => a + s.targetLength, 0) /
      strands.filter((s) => s.layer === 'leftSide').length;
    const centerCrown = strands.filter(
      (s) => s.layer === 'crown' && Math.abs(s.zone - 0.5) < 0.12
    );
    const centerCrownAvg =
      centerCrown.reduce((a, s) => a + s.targetLength, 0) / centerCrown.length;

    expect(leftSideAvg).toBeLessThan(0.08);
    expect(centerCrownAvg).toBeGreaterThan(0.8);
  });

  it('defines at least 8 distinct haircuts with valid targets in [0, 1]', () => {
    expect(HAIRCUTS.length).toBeGreaterThanOrEqual(8);
    for (const cut of HAIRCUTS) {
      const strands = createStrandsForHaircut(cut);
      for (const s of strands) {
        expect(s.targetLength).toBeGreaterThanOrEqual(0);
        expect(s.targetLength).toBeLessThanOrEqual(1);
        expect(s.length).toBeGreaterThan(0.85);
      }
    }
  });

  it('scissors slice a strand precisely at the swipe intersection point', () => {
    const cut = getHaircutById('bob');
    const strands = createStrandsForHaircut(cut);
    const target = strands.find((s) => s.layer === 'crown' && Math.abs(s.zone - 0.5) < 0.08)!;
    const tip = getStrandTip(target);
    const midX = (target.rootX + tip.x) / 2;
    const midY = (target.rootY + tip.y) / 2;

    // Swipe perpendicularly right across the midpoint of the strand
    const result = applyToolStroke(
      [target],
      'scissors',
      { x: midX - 25, y: midY },
      { x: midX + 25, y: midY },
      '#222',
      1.0
    );

    expect(result.strandsCut).toBe(1);
    expect(target.length).toBeGreaterThan(0.35);
    expect(target.length).toBeLessThan(0.65);
    expect(result.newClippings.length).toBe(1);
  });

  it('clippers buzz touched strands down to stubble while razor shaves to bare skin (0)', () => {
    const cut = getHaircutById('mohawk');
    const sClip = createStrandsForHaircut(cut).find((s) => s.layer === 'leftSide')!;
    const sRazor = createStrandsForHaircut(cut).find((s) => s.layer === 'leftSide')!;

    applyToolStroke(
      [sClip],
      'clippers',
      { x: sClip.rootX - 5, y: sClip.rootY - 5 },
      { x: sClip.rootX + 5, y: sClip.rootY + 5 },
      '#222',
      1.0
    );
    applyToolStroke(
      [sRazor],
      'razor',
      { x: sRazor.rootX - 5, y: sRazor.rootY - 5 },
      { x: sRazor.rootX + 5, y: sRazor.rootY + 5 },
      '#222',
      1.0
    );

    expect(sClip.length).toBeLessThanOrEqual(0.12);
    expect(sClip.length).toBeGreaterThan(0.04);
    expect(sRazor.length).toBe(0);
  });

  it('triggers over-cut anger when cutting below targetLength - tolerance, and no anger when trimming excess', () => {
    const mohawk = getHaircutById('mohawk');
    const strands = createStrandsForHaircut(mohawk);
    const sideStrand = strands.find((s) => s.layer === 'leftSide')!; // target 0.0
    const centerStrand = strands.find(
      (s) => s.layer === 'crown' && Math.abs(s.zone - 0.5) < 0.06
    )!; // target ~0.95

    const cleanRes = applyToolStroke(
      [sideStrand],
      'razor',
      { x: sideStrand.rootX - 6, y: sideStrand.rootY },
      { x: sideStrand.rootX + 6, y: sideStrand.rootY },
      '#222',
      1.0
    );
    expect(cleanRes.overcutCount).toBe(0);
    expect(cleanRes.overcutAngerDelta).toBe(0);

    const badRes = applyToolStroke(
      [centerStrand],
      'clippers',
      { x: centerStrand.rootX - 8, y: centerStrand.rootY },
      { x: centerStrand.rootX + 8, y: centerStrand.rootY },
      '#222',
      1.0
    );
    expect(badRes.overcutCount).toBe(1);
    expect(badRes.overcutAngerDelta).toBeGreaterThan(0);
  });

  it('scores an exact match at 100%, penalizes uncut hair, and penalizes over-cuts harder than excess', () => {
    const cut = getHaircutById('fade');
    const perfect = createStrandsForHaircut(cut);
    for (const s of perfect) s.length = s.targetLength;
    expect(evaluateHairMatch(perfect, 0).matchScore).toBe(100);

    const uncut = createStrandsForHaircut(cut);
    expect(evaluateHairMatch(uncut, 0).matchScore).toBeLessThan(55);

    // Compare uniform +0.35 excess vs -0.35 overcut on strands with room
    const base = createStrandsForHaircut(getHaircutById('bob'));
    const excessStrands = base.map((s) => ({ ...s, length: Math.min(1, s.targetLength + 0.35) }));
    const overcutStrands = base.map((s) => ({ ...s, length: Math.max(0, s.targetLength - 0.35) }));

    const excessEval = evaluateHairMatch(excessStrands, 0);
    const overcutEval = evaluateHairMatch(overcutStrands, 0);
    expect(overcutEval.matchScore).toBeLessThan(excessEval.matchScore);
  });
});
