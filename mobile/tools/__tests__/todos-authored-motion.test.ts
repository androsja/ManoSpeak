import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'todos.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'todos.motion.json'), 'utf8'));
const {buildMotion} = require('../generate-todos-motion-draft.cjs');
const frames = motion.frames as MotionFrame[];

const handAt = (frame: MotionFrame, side: 'left' | 'right') => {
  const start = side === 'left' ? 33 : 54;
  return frame.bodyHands.slice(start, start + 21);
};
const palmNormal = (frame: MotionFrame, side: 'left' | 'right') => {
  const hand = handAt(frame, side);
  const forward = hand[9].map((value, axis) => value - hand[0][axis]);
  const across = hand[5].map((value, axis) => value - hand[17][axis]);
  const normal = [
    across[1] * forward[2] - across[2] * forward[1],
    across[2] * forward[0] - across[0] * forward[2],
    across[0] * forward[1] - across[1] * forward[0],
  ];
  const length = Math.hypot(...normal);
  return normal.map(value => (side === 'right' ? value : -value) / length);
};
const frameAt = (ms: number) => Math.round(ms * recipe.fps / 1000);
const contactFrame = frameAt(recipe.strokeDurationMs);

describe('Authored TODOS draft (INSOR PDF page 65)', () => {
  it('rebuilds deterministically and parses with uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(frameAt(recipe.durationMs) + 1);
    expect(frames.every(frame => frame.bodyHands.length === 75
      && frame.face.length === 468
      && frame.face.flat().every(value => value === 0)
      && frame.bodyHands.flat().every(Number.isFinite))).toBe(true);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePdfPage).toBe(65);
    expect(motion.avatarProfile.forceTwoHands).toBe(true);
  });

  it('lifts the initially horizontal support hand and angles it inward', () => {
    const initial = handAt(frames[0], 'left');
    const lifted = handAt(frames[frameAt(833)], 'left');
    expect(Math.abs(initial[12][1] - initial[0][1])).toBeLessThan(0.025);
    expect(lifted[0][1]).toBeLessThan(initial[0][1] - 0.07);
    expect(lifted[12][1]).toBeLessThan(lifted[0][1] - 0.05);
    for (const frame of frames) {
      const left = handAt(frame, 'left');
      expect(left[12][0]).toBeLessThan(left[0][0] - 0.15);
      expect(palmNormal(frame, 'left')[2]).toBeGreaterThan(0.99);
    }
  });

  it('opens outward, dips thumb-inward and sweeps under the left hand before rising behind it', () => {
    const rightAt = (ms: number) => handAt(frames[frameAt(ms)], 'right');
    const start = rightAt(0);
    const outward = rightAt(200);
    const lowered = rightAt(367);
    const dip = rightAt(633);
    const sweep = rightAt(833);
    const rise = rightAt(1033);
    expect(motion.authoring.ownerVisualReference).toContain('Seven sequential stills');
    expect(palmNormal(frames[0], 'right')[2]).toBeLessThan(-0.98);
    expect(outward[0][0]).toBeLessThan(start[0][0] - 0.08);
    expect(lowered[0][1]).toBeGreaterThan(outward[0][1] + 0.08);
    expect(lowered[12][1]).toBeLessThan(lowered[0][1] - 0.15);
    expect(dip[12][1]).toBeGreaterThan(dip[0][1] + 0.12);
    expect(dip[4][0]).toBeGreaterThan(dip[12][0]);
    expect(sweep[12][0]).toBeGreaterThan(sweep[0][0] + 0.18);
    expect(Math.abs(sweep[12][1] - sweep[0][1])).toBeLessThan(0.03);
    expect(sweep[12][1]).toBeGreaterThan(frames[frameAt(833)].bodyHands[15][1] + 0.06);
    expect(rise[12][1]).toBeLessThan(rise[0][1] - 0.08);
    expect(rise[12][2]).toBeGreaterThan(frames[frameAt(1033)].bodyHands[15][2]);
    expect(rise[0][0]).toBeLessThan(rightAt(1200)[0][0]);
  });

  it('keeps the elbow outside the torso and the wrist forward through frame 16', () => {
    const hand = handAt(frames[16], 'right');
    expect(hand[12][2]).toBeLessThan(hand[0][2] - 0.14);
    expect(hand[12][0]).toBeGreaterThan(hand[0][0] + 0.08);
    for (const {bodyHands} of frames.slice(12, 20)) {
      const shoulder = bodyHands[12];
      const elbow = bodyHands[14];
      const wrist = bodyHands[16];
      expect(elbow[0]).toBeLessThan(shoulder[0]);
      expect(elbow[2]).toBeLessThan(shoulder[2] - 0.2);
      expect(wrist[2]).toBeLessThan(bodyHands[15][2] - 0.08);
      expect(wrist[0]).toBeLessThan(bodyHands[11][0]);
    }
  });

  it('keeps the four fingers together and the thumb apart in both hands', () => {
    for (const frame of frames) {
      for (const side of ['left', 'right'] as const) {
        const hand = handAt(frame, side);
        const indexToPinky = Math.hypot(...hand[8].map((value, axis) => value - hand[20][axis]));
        const thumbToIndex = Math.hypot(...hand[4].map((value, axis) => value - hand[8][axis]));
        expect(indexToPinky).toBeLessThan(0.04);
        expect(thumbToIndex).toBeGreaterThan(0.1);
      }
    }
  });

  it('finishes with crossed diagonals and the right dorsum meeting the left palm', () => {
    const frame = frames[contactFrame];
    const right = handAt(frame, 'right');
    const left = handAt(frame, 'left');
    expect(palmNormal(frame, 'right')[2]).toBeGreaterThan(0.99);
    expect(palmNormal(frame, 'left')[2]).toBeGreaterThan(0.99);
    expect(right[12][0]).toBeGreaterThan(right[0][0] + 0.14);
    expect(right[12][1]).toBeLessThan(right[0][1] - 0.1);
    expect(right[4][0]).toBeLessThan(left[4][0]);
    expect(right[4][1]).toBeLessThan(right[0][1] - 0.1);
    expect(left[4][1]).toBeLessThan(left[0][1] - 0.1);
    expect(right[0][1]).toBeLessThan(left[0][1]);
    // Check the crossing at the center of the hands and their front-to-back order.
    const crossing = left[10].map((value, axis) => (value + left[11][axis]) / 2);
    expect(Math.hypot(right[14][0] - crossing[0], right[14][1] - crossing[1])).toBeLessThan(0.02);
    const depthGap = right[14][2] - crossing[2];
    expect(depthGap).toBeGreaterThan(0);
    expect(depthGap).toBeLessThan(0.035);
    expect(frames.at(-1)).toEqual(frame);
  });
});
