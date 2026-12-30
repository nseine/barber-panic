import { describe, expect, it } from 'vitest';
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
} from '../src/game/engine';
import { HEAD_CX, HEAD_CY, MAX_STRIKES } from '../src/game/types';

describe('barber panic game engine', () => {
  it('starts a shift in intro phase and transitions to playing with full timer and 0 anger', () => {
    const state = createInitialState(0);
    beginShift(state);
    expect(state.phase).toBe('intro');
    expect(state.customerIndex).toBe(1);
    expect(state.strikes).toBe(0);

    startCustomerCutting(state);
    expect(state.phase).toBe('playing');
    expect(state.timeRemaining).toBeGreaterThanOrEqual(20);
    expect(state.anger).toBe(0);
  });

  it('spikes anger on ear nick with per-zone cooldown so one graze does not instant-kill', () => {
    const state = createInitialState(0);
    beginShift(state);
    startCustomerCutting(state);
    selectTool(state, 'razor');

    // Clear nearby hair so ear is truly exposed, then swipe across outer left ear lobe (-86, 12)
    for (const s of state.strands) s.length = 0;
    // With default NW blade offset (-10, -10), cursor at (-76, 22) puts blade edge right on leftEar (-86, 12)
    handlePointerDown(state, { x: HEAD_CX - 112, y: HEAD_CY + 22 });
    const ev1 = handlePointerMove(state, { x: HEAD_CX - 76, y: HEAD_CY + 22 });
    expect(ev1.nickZone).toBe('leftEar');
    const angerAfterFirstNick = state.anger;
    expect(angerAfterFirstNick).toBeGreaterThanOrEqual(20);
    expect(state.nickMarks.length).toBe(1);

    // Immediate next frame on the same ear should be protected by cooldown
    const ev2 = handlePointerMove(state, { x: HEAD_CX - 78, y: HEAD_CY + 24 });
    expect(ev2.nickZone).toBeNull();
    expect(state.anger).toBe(angerAfterFirstNick);

    // After 0.5s cooldown passes, another graze triggers again
    stepGame(state, 0.5);
    const ev3 = handlePointerMove(state, { x: HEAD_CX - 75, y: HEAD_CY + 20 });
    expect(ev3.nickZone).toBe('leftEar');
    expect(state.anger).toBeGreaterThan(angerAfterFirstNick);
  });

  it('does NOT nick the face when trimming overgrown bangs hanging over the forehead', () => {
    const state = createInitialState(0);
    beginShift(state);
    startCustomerCutting(state);
    selectTool(state, 'scissors');

    // Swipe horizontally across bangs at forehead/brow level (y = -8, right where bangs hang)
    handlePointerDown(state, { x: HEAD_CX - 55, y: HEAD_CY - 8 });
    const ev = handlePointerMove(state, { x: HEAD_CX + 55, y: HEAD_CY - 8 });

    expect(ev.cutSnips).toBeGreaterThan(0);
    expect(ev.nickZone).toBeNull();
    expect(state.nicksCount).toBe(0);
  });

  it('does NOT nick the ear when buzzing sideburn hair close to the side of the head', () => {
    const state = createInitialState(0);
    beginShift(state);
    startCustomerCutting(state);
    selectTool(state, 'clippers');

    // Swipe vertically right down the left sideburn (x = -70, y = -20 -> +25) next to the ear
    handlePointerDown(state, { x: HEAD_CX - 70, y: HEAD_CY - 20 });
    const ev = handlePointerMove(state, { x: HEAD_CX - 70, y: HEAD_CY + 25 });

    expect(ev.cutSnips).toBeGreaterThan(0);
    expect(ev.nickZone).toBeNull();
    expect(state.nicksCount).toBe(0);
  });

  it('triggers an instant angry walkout and increments strikes when anger hits 100', () => {
    const state = createInitialState(0);
    beginShift(state);
    startCustomerCutting(state);
    selectTool(state, 'razor');
    state.anger = 85;
    for (const s of state.strands) s.length = 0;

    // With NW blade offset (-10, -10), cursor at (+96, 22) puts blade edge right on rightEar (+86, 12)
    handlePointerDown(state, { x: HEAD_CX + 125, y: HEAD_CY + 22 });
    const ev = handlePointerMove(state, { x: HEAD_CX + 96, y: HEAD_CY + 22 });

    expect(state.anger).toBe(100);
    expect(ev.walkoutTriggered).toBe(true);
    expect(state.phase).toBe('walkout');
    expect(state.strikes).toBe(1);

    // Walkout animation finishes into reveal screen
    stepGame(state, 1.5);
    expect(state.phase).toBe('reveal');
    expect(state.lastEvaluation?.passed).toBe(false);
    expect(state.lastEvaluation?.walkoutReason).toBe('anger');
  });

  it('counts down timer and triggers buzzer reveal (or walkout if furious) at 0:00', () => {
    const state = createInitialState(0);
    beginShift(state);
    startCustomerCutting(state);

    // Set perfect hair so beating the buzzer passes
    for (const s of state.strands) s.length = s.targetLength;
    state.timeRemaining = 0.2;
    stepGame(state, 0.3);

    expect(state.phase).toBe('reveal');
    expect(state.lastEvaluation?.passed).toBe(true);
    expect(state.lastEvaluation?.speedBonus).toBe(0);

    // Next customer with high anger + expired clock triggers instant walkout
    nextCustomer(state);
    startCustomerCutting(state);
    state.anger = 80;
    state.timeRemaining = 0.1;
    stepGame(state, 0.2);

    expect(state.phase).toBe('walkout');
    expect(state.strikes).toBe(1);
  });

  it('runs a telegraphed sneeze hazard that moves the head and cuts under a held finger', () => {
    const state = createInitialState(0);
    beginShift(state);
    startCustomerCutting(state);

    // Force a sneeze telegraph soon
    state.nextHazardIn = 0.05;
    const ev1 = stepGame(state, 0.1);
    expect(state.hazard.stage).toBe('telegraph');
    expect(ev1.hazardTelegraph).not.toBeNull();

    // Hold finger right on an ear while telegraph completes into active movement
    selectTool(state, 'clippers');
    handlePointerDown(state, { x: HEAD_CX - 80, y: HEAD_CY + 10 });

    let sawActive = false;
    let maxHeadMove = 0;
    for (let i = 0; i < 30; i++) {
      stepGame(state, 0.05);
      if (state.hazard.stage === 'active') {
        sawActive = true;
        maxHeadMove = Math.max(
          maxHeadMove,
          Math.hypot(state.headOffsetX, state.headOffsetY) + Math.abs(state.headRotation) * 50
        );
      }
    }
    handlePointerUp(state);

    expect(sawActive).toBe(true);
    expect(maxHeadMove).toBeGreaterThan(5);
  });

  it('ends the shift in gameover after 3 strikes', () => {
    const state = createInitialState(0);
    beginShift(state);

    for (let i = 0; i < MAX_STRIKES; i++) {
      startCustomerCutting(state);
      // Submit totally uncut hair -> fail -> +1 strike
      finishCustomerEarly(state);
      expect(state.phase).toBe('reveal');
      expect(state.lastEvaluation?.passed).toBe(false);
      expect(state.strikes).toBe(i + 1);
      nextCustomer(state);
    }

    expect(state.phase).toBe('gameover');
  });

  it('adjusts blade angle and brush size via two-finger twist & pinch gestures, plus zoom toggle', () => {
    const state = createInitialState(0);
    beginShift(state);
    startCustomerCutting(state);

    const startScale = state.brushScale;
    const startAngle = state.bladeAngle;

    // Pinch outward (+40% distance) and twist clockwise (+0.6 rad)
    applyTwoFingerGesture(state, 1.4, 0.6);
    expect(state.brushScale).toBeGreaterThan(startScale);
    expect(state.bladeAngle).toBeGreaterThan(startAngle);

    expect(state.zoomed).toBe(false);
    toggleZoom(state);
    expect(state.zoomed).toBe(true);
  });

  it('uses continuous blade angle so angling away from an ear avoids nicking it', () => {
    const state = createInitialState(0);
    beginShift(state);
    startCustomerCutting(state);
    selectTool(state, 'razor');
    state.brushScale = 0.6;
    for (const s of state.strands) s.length = 0;

    // Pointing blade NE (-PI/4, up-right away from left ear) keeps edge clear of (-86, 12)
    state.bladeAngle = -Math.PI * 0.25;
    handlePointerDown(state, { x: HEAD_CX - 73, y: HEAD_CY + 14 });
    const safeEv = handlePointerMove(state, { x: HEAD_CX - 73, y: HEAD_CY + 10 });
    expect(safeEv.nickZone).toBeNull();
    handlePointerUp(state);

    // Pointing blade NW (-3*PI/4, up-left directly into left ear) nicks (-86, 12)
    state.bladeAngle = -Math.PI * 0.75;
    handlePointerDown(state, { x: HEAD_CX - 64, y: HEAD_CY + 30 });
    const nickEv = handlePointerMove(state, { x: HEAD_CX - 76, y: HEAD_CY + 20 });
    expect(nickEv.nickZone).toBe('leftEar');
  });

  it('penalizes anger when using razor directly on untrimmed long hair', () => {
    const state = createInitialState(0);
    beginShift(state);
    startCustomerCutting(state);
    selectTool(state, 'razor');

    const downEv = handlePointerDown(state, { x: HEAD_CX - 40, y: HEAD_CY - 95 });
    const moveEv = handlePointerMove(state, { x: HEAD_CX + 40, y: HEAD_CY - 95 });

    expect(downEv.razorSnagTriggered || moveEv.razorSnagTriggered).toBe(true);
    expect(state.anger).toBeGreaterThan(0);
  });

  it('causes shock & faint head droop on big chunk over-cut, rescued by propping head + growSpray', () => {
    const state = createInitialState(0);
    beginShift(state);
    nextCustomer(state); // Customer 2: Mohawk (big center crown target!)
    startCustomerCutting(state);
    selectTool(state, 'clippers');
    state.brushScale = 1.5;

    // Chop straight through the prized mohawk crown!
    handlePointerDown(state, { x: HEAD_CX - 45, y: HEAD_CY - 95 });
    const shockEv = handlePointerMove(state, { x: HEAD_CX + 45, y: HEAD_CY - 95 });
    handlePointerUp(state);

    expect(shockEv.faintTriggered || state.faint.active).toBe(true);
    expect(state.faint.active).toBe(true);

    // Head droops while fainted
    stepGame(state, 0.5);
    expect(state.faint.droopAmount).toBeGreaterThan(0.3);

    // Prop head back upright with left finger!
    propFaintingHead(state, 1.0);
    expect(state.faint.droopAmount).toBeLessThan(0.25);

    // Spray growSpray across the ruined crown while propped to wake them up!
    selectTool(state, 'growSpray');
    let recovered = false;
    for (let i = 0; i < 6; i++) {
      propFaintingHead(state, 1.0);
      handlePointerDown(state, { x: HEAD_CX - 35, y: HEAD_CY - 95 });
      const ev = handlePointerMove(state, { x: HEAD_CX + 35, y: HEAD_CY - 95 });
      handlePointerUp(state);
      if (ev.faintRecovered || !state.faint.active) {
        recovered = true;
        break;
      }
    }
    expect(recovered).toBe(true);
    expect(state.faint.active).toBe(false);
  });

  it('replenishes countdown time on clean cutting behavior', () => {
    const state = createInitialState(0);
    beginShift(state); // Customer 1: Clean Buzz (everything is excess hair -> clean cuts!)
    startCustomerCutting(state);
    expect(state.timeLimit).toBeGreaterThanOrEqual(35);

    state.timeRemaining = 20;
    selectTool(state, 'clippers');
    state.brushScale = 1.4;
    handlePointerDown(state, { x: HEAD_CX - 85, y: HEAD_CY - 80 });
    const ev = handlePointerMove(state, { x: HEAD_CX + 85, y: HEAD_CY - 80 });
    handlePointerUp(state);

    expect(ev.timeBonusSec).toBeGreaterThan(0);
    expect(state.timeRemaining).toBeGreaterThan(20);
  });

  it('funny distraction/stall drops anger and blinds over-cut detection while active, letting you shave bald without walkout', () => {
    const state = createInitialState(0);
    beginShift(state);
    nextCustomer(state);
    startCustomerCutting(state);
    state.anger = 65;

    const stallEv = triggerDistraction(state);
    expect(stallEv.distractionTriggered).not.toBeNull();
    expect(state.distraction).not.toBeNull();
    expect(state.anger).toBeLessThan(65);
    expect(state.stallsRemaining).toBe(2);

    const angerWhileStalled = state.anger;
    // Pre-trim crown so razor shaves cleanly to 0 without snagging, while blinded by hot towel!
    for (const s of state.strands) s.length = 0.22;
    selectTool(state, 'razor');
    state.brushScale = 1.55;
    handlePointerDown(state, { x: HEAD_CX - 40, y: HEAD_CY - 95 });
    handlePointerMove(state, { x: HEAD_CX + 40, y: HEAD_CY - 95 });
    handlePointerUp(state);

    expect(state.anger).toBe(angerWhileStalled);
    expect(state.baldRatio).toBeGreaterThan(0);

    stepGame(state, 2.0);
    stepGame(state, 2.0);
    stepGame(state, 1.5);
    expect(state.distraction).toBeNull();
  });
});
