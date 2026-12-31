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

describe('Authored MARTES draft (INSOR page 131 / PDF page 183)', () => {
  it('rebuilds deterministic v2 frames without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(64);
    expect(motion.publicationReview.status).toBe('draft');
    expect(recipe.status).toBe('draft');
    expect(motion.avatarProfile.activeHand).toBe('right');
    expect(motion.avatarProfile.forceTwoHands).toBe(false);
    expect(frames.every(frame => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('holds configuration M with index, middle, and ring hanging downward over the tucked thumb', () => {
    const downFrames = [16, 18, 36, 38, 56, 63];
    frames.forEach(frame => {
      const hand = frame.bodyHands.slice(54, 75);
      // Extended M fingertips show natural visible separation; pinky stays curled into palm.
      expect(distance(hand[8], hand[12])).toBeGreaterThan(0.036);
      expect(distance(hand[8], hand[12])).toBeLessThan(0.055);
      expect(distance(hand[12], hand[16])).toBeGreaterThan(0.034);
      expect(distance(hand[12], hand[16])).toBeLessThan(0.055);
      expect(distance(hand[20], hand[17])).toBeLessThan(0.045);
      // Thumb tucks behind the ring/middle fingers without sticking past the inner edge.
      expect(hand[4][2]).toBeGreaterThan(hand[10][2]);
      expect(hand[4][0]).toBeLessThan(hand[6][0]);
      // All landmarks stay well inside the 100% phone viewport margins.
      expect(Math.min(...hand.map(point => point[0]))).toBeGreaterThan(0.2);
    });

    downFrames.forEach(frameIndex => {
      const hand = frames[frameIndex].bodyHands.slice(54, 75);
      [[5, 8], [9, 12], [13, 16]].forEach(([base, tip]) => {
        expect(hand[tip][1]).toBeGreaterThan(hand[base][1] + 0.09);
        expect(hand[tip][1]).toBeGreaterThan(0.77);
      });
    });
  });

  it('moves the M hand smoothly up and down three times over the upper chest', () => {
    const at = (label: string) => {
      const key = recipe.keyframes.find((entry: {label: string}) => entry.label === label);
      return frames[Math.round((key.ms * recipe.fps) / 1000)].bodyHands;
    };
    const [up1, down1, up2, down2, up3, down3] = [
      'up-1', 'down-1', 'up-2', 'down-2', 'up-3', 'down-3',
    ].map(name => at(name)[16]);
    expect(down1[1]).toBeGreaterThan(up1[1] + 0.14);
    expect(up2[1]).toBeLessThan(down1[1] - 0.14);
    expect(down2[1]).toBeGreaterThan(up2[1] + 0.14);
    expect(up3[1]).toBeLessThan(down2[1] - 0.14);
    expect(down3[1]).toBeGreaterThan(up3[1] + 0.14);
  });

  it('keeps arm lengths constant and moves smoothly without jumps', () => {
    frames.forEach(({bodyHands}) => {
      expect(distance(bodyHands[12], bodyHands[14])).toBeCloseTo(recipe.arm.upperArm, 3);
      expect(distance(bodyHands[14], bodyHands[16])).toBeCloseTo(recipe.arm.forearm, 3);
    });
    const tips = frames.map(frame => frame.bodyHands[66]);
    expect(Math.max(...tips.slice(1).map((tip, index) => distance(tip, tips[index])))).toBeLessThan(0.05);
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
