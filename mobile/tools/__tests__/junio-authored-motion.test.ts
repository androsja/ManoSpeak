import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {auditCapturedHandTracking} from '../../src/services/CapturedHandTrackingQuality';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'junio.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'junio.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-junio-motion-draft.cjs');

const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));

function palmNormal(frame: MotionFrame): [number, number, number] {
  const hand = frame.bodyHands.slice(54, 75);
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

describe('Authored JUNIO draft (INSOR page 137 / PDF page 189)', () => {
  it('rebuilds deterministic v2 frames without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(43);
    expect(motion.publicationReview.status).toBe('draft');
    expect(recipe.status).toBe('draft');
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('touches the nose with 1 finger at frame 15, descends quickly while forming H by frame 28, and lowers into N at frame 35', () => {
    const frames = motion.frames as MotionFrame[];
    const oneFingerHand = frames[15].bodyHands.slice(54, 75);
    const midwayHand = frames[20].bodyHands.slice(54, 75);
    const twoFingerHand = frames[28].bodyHands.slice(54, 75);
    const endHand = frames[35].bodyHands.slice(54, 75);

    // Frame 15 (500 ms): only the index finger is extended at the right side of the nose.
    expect(distance(oneFingerHand[8], oneFingerHand[5])).toBeGreaterThan(0.11);
    expect(distance(oneFingerHand[8], recipe.noseTarget)).toBeLessThan(0.05);
    expect(distance(oneFingerHand[12], oneFingerHand[9])).toBeLessThan(0.06);
    expect(distance(oneFingerHand[16], oneFingerHand[13])).toBeLessThan(0.06);
    expect(distance(oneFingerHand[20], oneFingerHand[17])).toBeLessThan(0.05);

    // The hand starts descending right away while the middle finger is still not fully extended.
    expect(midwayHand[0][1]).toBeGreaterThan(oneFingerHand[0][1] + 0.005);
    expect(distance(midwayHand[12], midwayHand[9])).toBeLessThan(0.12);

    // Frame 28 (~933 ms): index and middle are extended together ('H') after a continuous descent.
    expect(distance(twoFingerHand[8], twoFingerHand[5])).toBeGreaterThan(0.11);
    expect(distance(twoFingerHand[12], twoFingerHand[9])).toBeGreaterThan(0.12);
    expect(distance(twoFingerHand[8], twoFingerHand[12])).toBeLessThan(0.03);
    expect(twoFingerHand[0][1]).toBeGreaterThan(oneFingerHand[0][1] + 0.03);

    // Frame 35 (~1167 ms): the hand lowers further with both fingers pointing down ('N').
    expect(endHand[0][1]).toBeGreaterThan(twoFingerHand[0][1] + 0.03);
    expect(endHand[8][1]).toBeGreaterThan(endHand[5][1] + 0.05);
    expect(endHand[12][1]).toBeGreaterThan(endHand[9][1] + 0.05);
    expect(distance(endHand[8], endHand[12])).toBeLessThan(0.03);
    expect(palmNormal(frames[35])[1]).toBeGreaterThan(0.7);
    expect(endHand[0][1]).toBeGreaterThan(0.73);
  });

  it('hides the thumb across the palm behind the bent index and middle without crossing them', () => {
    const segmentDistance = (p: number[], a: number[], b: number[]) => {
      const ab = b.map((v, i) => v - a[i]);
      const ap = p.map((v, i) => v - a[i]);
      const t = Math.max(0, Math.min(1, ap.reduce((s, v, i) => s + v * ab[i], 0) / ab.reduce((s, v) => s + v * v, 0)));
      return distance(p as [number, number, number], a.map((v, i) => v + ab[i] * t) as [number, number, number]);
    };
    const fingerSegments = [[5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12]];
    (motion.frames as MotionFrame[]).slice(13).forEach(frame => {
      const hand = frame.bodyHands.slice(54, 75);
      [2, 3, 4].forEach(joint => {
        fingerSegments.forEach(([a, b]) => {
          expect(segmentDistance(hand[joint], hand[a], hand[b])).toBeGreaterThan(0.012);
        });
      });
      // The thumb crosses the palm over the curled ring and little fingers,
      // never curled over the back of the hand.
      const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]);
      const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);
      const across = sub(hand[5], hand[17]);
      const forward = sub(hand[9], hand[0]);
      const palmSide = [
        across[1] * forward[2] - across[2] * forward[1],
        across[2] * forward[0] - across[0] * forward[2],
        across[0] * forward[1] - across[1] * forward[0],
      ];
      expect(dot(sub(hand[4], hand[0]), palmSide)).toBeGreaterThan(0);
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

  it('rests the left arm beside the hip and records INSOR citations and alias', () => {
    motion.frames.forEach((frame: MotionFrame) => {
      expect(frame.bodyHands[15][1]).toBeGreaterThan(frame.bodyHands[23][1]);
      expect(frame.bodyHands[15][0]).toBeGreaterThan(frame.bodyHands[23][0]);
    });
    expect(motion.authoring).toMatchObject({referencePage: 137, referencePdfPage: 189});
    expect(motion.authoring.handshapeReference).toMatchObject({referencePage: 573, pdfPage: 625});
    const plan = resolveInstalledSignPlan('junio', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['JUNIO']);
  });
});
