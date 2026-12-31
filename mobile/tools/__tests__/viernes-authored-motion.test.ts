import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {auditCapturedHandTracking} from '../../src/services/CapturedHandTrackingQuality';
import type {MotionFrame} from '../../src/services/CompactSignMotion';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'viernes.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'viernes.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-viernes-motion-draft.cjs');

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

describe('Authored VIERNES draft (INSOR page 132 / PDF page 184)', () => {
  it('rebuilds deterministic v2 frames without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(49);
    expect(motion.publicationReview.status).toBe('draft');
    expect(recipe.status).toBe('draft');
    expect(motion.avatarProfile.activeHand).toBe('right');
    expect(motion.avatarProfile.forceTwoHands).toBe(false);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('holds configuration V palm-back beside the right shoulder and oscillates side-to-side three times', () => {
    const frames = motion.frames as MotionFrame[];
    const outerFrames = [9, 21, 33];
    const innerFrames = [15, 27, 39];
    const forearmLengths = frames.map(frame => distance(frame.bodyHands[14], frame.bodyHands[16]));
    const minElbowX = Math.min(...frames.map(frame => frame.bodyHands[14][0]));
    const maxElbowX = Math.max(...frames.map(frame => frame.bodyHands[14][0]));

    expect(maxElbowX - minElbowX).toBeLessThan(0.01);
    forearmLengths.forEach(length => {
      expect(length).toBeCloseTo(forearmLengths[0], 3);
    });

    frames.forEach(frame => {
      const hand = frame.bodyHands.slice(54, 75);
      // Index and middle point upward and diverge cleanly into configuration 'V'.
      expect(hand[8][1]).toBeLessThan(hand[5][1] - 0.09);
      expect(hand[12][1]).toBeLessThan(hand[9][1] - 0.09);
      expect(distance(hand[8], hand[12])).toBeGreaterThan(0.055);
      // Ring and pinky stay curled into the palm, and thumb tucks smoothly across.
      expect(distance(hand[16], hand[13])).toBeLessThan(0.045);
      expect(distance(hand[20], hand[17])).toBeLessThan(0.045);
      expect(distance(hand[4], hand[14])).toBeLessThan(0.045);
      // Palm faces backward toward the signer (+z) per INSOR text & SignWriting S10e00.
      expect(palmNormal(hand)[2]).toBeGreaterThan(0.92);
    });

    outerFrames.forEach((outerFrameIndex, idx) => {
      const innerWrist = frames[innerFrames[idx]].bodyHands[16];
      const outerWrist = frames[outerFrameIndex].bodyHands[16];
      expect(innerWrist[0] - outerWrist[0]).toBeGreaterThan(0.07);
      expect(Math.abs(innerWrist[2] - outerWrist[2])).toBeLessThan(0.002);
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

  it('keeps the left arm resting beside the hip and resolves speech aliases viernes', () => {
    motion.frames.forEach((frame: MotionFrame) => {
      expect(frame.bodyHands[15][1]).toBeGreaterThan(frame.bodyHands[23][1]);
      expect(frame.bodyHands[15][0]).toBeGreaterThan(frame.bodyHands[23][0]);
    });
    expect(motion.authoring).toMatchObject({referencePage: 132, referencePdfPage: 184});
    expect(motion.authoring.signWritingReference).toMatchObject({referencePage: 140, referencePdfPage: 154});
    const plan = resolveInstalledSignPlan('el viernes por la noche hay fiesta', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['VIERNES']);
  });
});
