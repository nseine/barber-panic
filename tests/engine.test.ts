import { describe, expect, it } from 'vitest';
import {
  beginShift,
  createInitialState,
  finishCustomerEarly,
  handlePointerDown,
  handlePointerMove,
  handlePointerUp,
  nextCustomer,
  selectTool,
  startCustomerCutting,
  stepGame,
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

    // Start outside the left ear (-80, 10, r=17) and swipe across it
    handlePointerDown(state, { x: HEAD_CX - 110, y: HEAD_CY + 10 });
    const ev1 = handlePointerMove(state, { x: HEAD_CX - 76, y: HEAD_CY + 10 });
    expect(ev1.nickZone).toBe('leftEar');
    const angerAfterFirstNick = state.anger;
    expect(angerAfterFirstNick).toBeGreaterThanOrEqual(20);
    expect(state.nickMarks.length).toBe(1);

    // Immediate next frame on the same ear should be protected by cooldown
    const ev2 = handlePointerMove(state, { x: HEAD_CX - 80, y: HEAD_CY + 12 });
    expect(ev2.nickZone).toBeNull();
    expect(state.anger).toBe(angerAfterFirstNick);

    // After 0.5s cooldown passes, another graze triggers again
    stepGame(state, 0.5);
    const ev3 = handlePointerMove(state, { x: HEAD_CX - 82, y: HEAD_CY + 8 });
    expect(ev3.nickZone).toBe('leftEar');
    expect(state.anger).toBeGreaterThan(angerAfterFirstNick);
  });

  it('triggers an instant angry walkout and increments strikes when anger hits 100', () => {
    const state = createInitialState(0);
    beginShift(state);
    startCustomerCutting(state);
    selectTool(state, 'razor');
    state.anger = 85;

    handlePointerDown(state, { x: HEAD_CX + 115, y: HEAD_CY + 10 });
    const ev = handlePointerMove(state, { x: HEAD_CX + 76, y: HEAD_CY + 10 });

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
});
