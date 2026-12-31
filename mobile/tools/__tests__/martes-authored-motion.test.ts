import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {auditCapturedHandTracking} from '../../src/services/CapturedHandTrackingQuality';
import type {MotionFrame} from '../../src/services/CompactSignMotion';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'martes.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'martes.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-martes-motion-draft.cjs');

const frames = motion.frames as MotionFrame[];
const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));

function palmNormal(hand: number[][]): [number, number, number] {
  const across = hand[5].map((value, axis) => value - hand[17][axis]);
  const forward = hand[9].map((value, axis) => value - hand[0][axis]);
  const raw: [number, number, number] = [
    across[1] * forward[2] - across[2] * forward[1],
    across[2] * forward[0] - across[0] * forward[2],
    across[0] * forward[1] - across[1] * forward[0],
  ];
  const length = Math.hypot(...raw);
  return [raw[0] / length, raw[1] / length, raw[2] / length];
}

describe('Authored MARTES draft (INSOR page 131 / PDF page 183)', () => {
  it('rebuilds deterministic v2 frames without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(52);
    expect(motion.publicationReview.status).toBe('draft');
    expect(recipe.status).toBe('draft');
    expect(motion.avatarProfile.activeHand).toBe('right');
    expect(motion.avatarProfile.forceTwoHands).toBe(false);
    expect(frames.every(frame => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('holds configuration M beside the shoulder and pulses forward three short times', () => {
    const forwardFrames = [11, 24, 37];
    const backFrames = [5, 18, 31, 44];

    frames.forEach(frame => {
      const hand = frame.bodyHands.slice(54, 75);
      // Index, middle, and ring form the 3-finger M roof pointing outward-forward (-x, -z) cleanly.
      [[5, 8], [9, 12], [13, 16]].forEach(([base, tip]) => {
        expect(hand[tip][0]).toBeLessThan(hand[base][0] - 0.03);
        expect(hand[tip][2]).toBeLessThan(hand[base][2] - 0.04);
      });
      // Adjacent extended M fingertips stay close together; pinky stays curled into palm.
      expect(distance(hand[8], hand[12])).toBeLessThan(0.03);
      expect(distance(hand[12], hand[16])).toBeLessThan(0.03);
      expect(distance(hand[20], hand[17])).toBeLessThan(0.045);
      // Wrist stays beside the right shoulder and all hand points remain inside the 100% margin.
      expect(frame.bodyHands[16][0]).toBeLessThan(frame.bodyHands[12][0] - 0.015);
      expect(Math.min(...hand.map(point => point[0]))).toBeGreaterThan(0.165);
      // Palm angles outward, downward, and forward toward the viewer.
      const normal = palmNormal(hand);
      expect(normal[0]).toBeLessThan(-0.35);
      expect(normal[1]).toBeGreaterThan(0.2);
      expect(normal[2]).toBeLessThan(-0.55);
    });

    forwardFrames.forEach((frameIndex, idx) => {
      const priorBack = frames[backFrames[idx]].bodyHands[16];
      const forwardWrist = frames[frameIndex].bodyHands[16];
      expect(forwardWrist[2]).toBeLessThan(priorBack[2] - 0.06);
      expect(forwardWrist[0]).toBeLessThan(priorBack[0] - 0.008);
      expect(forwardWrist[1]).toBeGreaterThan(priorBack[1] + 0.01);
    });
  });

  it('keeps arm lengths constant and moves smoothly without jumps', () => {
    frames.forEach(({bodyHands}) => {
      expect(distance(bodyHands[12], bodyHands[14])).toBeCloseTo(recipe.arm.upperArm, 3);
      expect(distance(bodyHands[14], bodyHands[16])).toBeCloseTo(recipe.arm.forearm, 3);
    });
    const tips = frames.map(frame => frame.bodyHands[66]);
    expect(Math.max(...tips.slice(1).map((tip, index) => distance(tip, tips[index])))).toBeLessThan(0.04);
  });

  it('preserves invariant phalanx lengths and passes hand tracking quality checks', () => {
    const segments: Array<[number, number]> = [
      [1, 2], [2, 3], [3, 4],
      [5, 6], [6, 7], [7, 8],
      [9, 10], [10, 11], [11, 12],
      [13, 14], [14, 15], [15, 16],
      [17, 18], [18, 19], [19, 20],
    ];
    const baseline = segments.map(([a, b]) => distance(frames[0].bodyHands[54 + a], frames[0].bodyHands[54 + b]));
    for (const frame of frames) {
      segments.forEach(([a, b], index) => {
        expect(distance(frame.bodyHands[54 + a], frame.bodyHands[54 + b])).toBeCloseTo(baseline[index], 4);
      });
    }
    const tracking = auditCapturedHandTracking(frames.map(frame => frame.bodyHands.slice(54, 75)));
    expect(tracking.palmOrientationFlipFrames).toEqual([]);
    expect(tracking.palmCollapseFrames).toEqual([]);
    expect(tracking.phalanxOutlierFrames).toEqual([]);
  });

  it('keeps the left arm resting beside the hip and resolves speech aliases martes', () => {
    frames.forEach(frame => {
      expect(frame.bodyHands[15][1]).toBeGreaterThan(frame.bodyHands[23][1]);
      expect(frame.bodyHands[15][0]).toBeGreaterThan(frame.bodyHands[23][0]);
    });
    expect(motion.authoring).toMatchObject({referencePage: 131, referencePdfPage: 183});
    const plan = resolveInstalledSignPlan('el martes nos vemos', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['MARTES']);
  });
});
