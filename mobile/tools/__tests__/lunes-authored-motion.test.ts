import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {auditCapturedHandTracking} from '../../src/services/CapturedHandTrackingQuality';
import type {MotionFrame} from '../../src/services/CompactSignMotion';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'lunes.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'lunes.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-lunes-motion-draft.cjs');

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

describe('Authored LUNES draft (INSOR page 131 / PDF page 183)', () => {
  it('rebuilds deterministic v2 frames without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(61);
    expect(motion.publicationReview.status).toBe('draft');
    expect(recipe.status).toBe('draft');
    expect(motion.avatarProfile.activeHand).toBe('right');
    expect(motion.avatarProfile.forceTwoHands).toBe(false);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('pivots configuration L on a smooth clock-hand arc around a nearly still elbow', () => {
    const frames = motion.frames as MotionFrame[];
    const inwardFrames = [13, 30, 47];
    const outerFrames = [5, 22, 39];
    const forearmLengths = frames.map(frame => distance(frame.bodyHands[14], frame.bodyHands[16]));
    const minElbowX = Math.min(...frames.map(frame => frame.bodyHands[14][0]));
    const maxElbowX = Math.max(...frames.map(frame => frame.bodyHands[14][0]));

    // Elbow stays nearly stationary while forearm radius remains constant across the clock-hand sweep.
    expect(maxElbowX - minElbowX).toBeLessThan(0.01);
    forearmLengths.forEach(length => {
      expect(length).toBeCloseTo(forearmLengths[0], 3);
    });

    frames.forEach(frame => {
      const hand = frame.bodyHands.slice(54, 75);
      // Index points upward, thumb extends medially (+x), middle/ring/pinky are curled.
      expect(hand[8][1]).toBeLessThan(hand[5][1] - 0.09);
      expect(hand[4][0]).toBeGreaterThan(hand[2][0] + 0.04);
      expect(distance(hand[12], hand[9])).toBeLessThan(0.06);
      expect(distance(hand[16], hand[13])).toBeLessThan(0.06);
      expect(distance(hand[20], hand[17])).toBeLessThan(0.055);
      // Palm faces forward (-z).
      expect(palmNormal(hand)[2]).toBeLessThan(-0.95);
    });

    inwardFrames.forEach((frameIndex, idx) => {
      const priorOuter = frames[outerFrames[idx]].bodyHands[16];
      const inwardWrist = frames[frameIndex].bodyHands[16];
      // Clock-hand arc sweeps inward (+x) and drops slightly downward (+y).
      expect(inwardWrist[0]).toBeGreaterThan(priorOuter[0] + 0.05);
      expect(inwardWrist[1]).toBeGreaterThan(priorOuter[1] + 0.008);
      expect(inwardWrist[1]).toBeLessThan(priorOuter[1] + 0.03);
      expect(Math.abs(inwardWrist[2] - priorOuter[2])).toBeLessThan(0.002);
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

  it('keeps the left arm resting beside the hip and resolves the speech alias lunes', () => {
    motion.frames.forEach((frame: MotionFrame) => {
      expect(frame.bodyHands[15][1]).toBeGreaterThan(frame.bodyHands[23][1]);
      expect(frame.bodyHands[15][0]).toBeGreaterThan(frame.bodyHands[23][0]);
    });
    expect(motion.authoring).toMatchObject({referencePage: 131, referencePdfPage: 183});
    expect(motion.authoring.signWritingReference).toMatchObject({referencePage: 75, referencePdfPage: 89});
    const plan = resolveInstalledSignPlan('lunes', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['LUNES']);
  });
});
