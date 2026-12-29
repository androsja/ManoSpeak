import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {auditCapturedHandTracking} from '../../src/services/CapturedHandTrackingQuality';
import type {MotionFrame} from '../../src/services/CompactSignMotion';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'noviembre.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'noviembre.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-noviembre-motion-draft.cjs');

const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));

describe('Authored NOVIEMBRE draft (INSOR page 138 / PDF page 190)', () => {
  it('rebuilds deterministic v2 frames without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(34);
    expect(motion.publicationReview.status).toBe('draft');
    expect(recipe.status).toBe('draft');
    expect(motion.avatarProfile.activeHand).toBe('right');
    expect(motion.avatarProfile.forceTwoHands).toBe(false);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('forms configuration H angled up-inward and taps the lower-right side of the neck twice', () => {
    const frames = motion.frames as MotionFrame[];
    const tapFrames = [0, 4, 16, 20];
    const withdrawFrames = [10, 27, 33];

    tapFrames.forEach(frameIndex => {
      const hand = frames[frameIndex].bodyHands.slice(54, 75);
      // Index and middle fingers are extended straight and close together ('H').
      expect(distance(hand[8], hand[5])).toBeGreaterThan(0.098);
      expect(distance(hand[12], hand[9])).toBeGreaterThan(0.108);
      expect(distance(hand[8], hand[12])).toBeLessThan(0.025);
      // Ring and pinky fingers are curled tightly into the palm.
      expect(distance(hand[16], hand[13])).toBeLessThan(0.035);
      expect(distance(hand[20], hand[17])).toBeLessThan(0.03);
      // Index & middle fingertips touch the lower-right neck target diagonally upward.
      const midTip = [0, 1, 2].map(axis => (hand[8][axis] + hand[12][axis]) / 2);
      expect(distance(midTip, recipe.neckTarget)).toBeLessThan(0.015);
      expect(hand[8][1]).toBeLessThan(hand[5][1] - 0.03);
      expect(hand[8][0]).toBeGreaterThan(hand[5][0] + 0.04);
    });

    // Clear diagonal outward-and-downward withdrawal between taps and at finish.
    withdrawFrames.forEach(frameIndex => {
      const hand = frames[frameIndex].bodyHands.slice(54, 75);
      const midTip = [0, 1, 2].map(axis => (hand[8][axis] + hand[12][axis]) / 2);
      expect(midTip[0]).toBeLessThan(recipe.neckTarget[0] - 0.025);
      expect(midTip[1]).toBeGreaterThan(recipe.neckTarget[1] + 0.015);
    });
  });

  it('preserves invariant phalanx lengths and passes hand tracking quality checks', () => {
    const frames = motion.frames as MotionFrame[];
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

  it('keeps the left arm resting beside the hip and resolves the speech alias noviembre', () => {
    motion.frames.forEach((frame: MotionFrame) => {
      expect(frame.bodyHands[15][1]).toBeGreaterThan(frame.bodyHands[23][1]);
      expect(frame.bodyHands[15][0]).toBeGreaterThan(frame.bodyHands[23][0]);
    });
    expect(motion.authoring).toMatchObject({referencePage: 138, referencePdfPage: 190});
    const plan = resolveInstalledSignPlan('noviembre', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['NOVIEMBRE']);
  });
});
