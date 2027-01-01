import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {auditCapturedHandTracking} from '../../src/services/CapturedHandTrackingQuality';
import type {MotionFrame} from '../../src/services/CompactSignMotion';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'domingo.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'domingo.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-domingo-motion-draft.cjs');

const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));

describe('Authored DOMINGO draft (INSOR page 133 / PDF page 185)', () => {
  it('rebuilds deterministic v2 frames without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(46);
    expect(motion.publicationReview.status).toBe('draft');
    expect(recipe.status).toBe('draft');
    expect(motion.avatarProfile.activeHand).toBe('right');
    expect(motion.avatarProfile.forceTwoHands).toBe(false);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('holds configuration A and draws a small cross with the thumb on the center forehead', () => {
    const frames = motion.frames as MotionFrame[];
    const upperArmLengths = frames.map(frame => distance(frame.bodyHands[12], frame.bodyHands[14]));
    const forearmLengths = frames.map(frame => distance(frame.bodyHands[14], frame.bodyHands[16]));

    upperArmLengths.forEach(length => expect(length).toBeCloseTo(recipe.arm.upperArm, 3));
    forearmLengths.forEach(length => expect(length).toBeCloseTo(recipe.arm.forearm, 3));

    frames.forEach(frame => {
      const hand = frame.bodyHands.slice(54, 75);
      // Four long fingers curled compactly into the palm; thumb extended upright beyond the index knuckle.
      [[5, 8], [9, 12], [13, 16], [17, 20]].forEach(([mcp, tip]) => {
        expect(distance(hand[tip], hand[mcp])).toBeLessThan(0.035);
      });
      expect(distance(hand[4], hand[2])).toBeGreaterThan(0.06);
      expect(distance(hand[4], hand[6])).toBeGreaterThan(0.045);
      // Curled fingers stay cleanly in front of the forehead surface without face clipping.
      expect(hand[6][2]).toBeLessThan(-0.255);
    });

    const topThumb = frames[4].bodyHands[58];
    const midVertThumb = frames[9].bodyHands[58];
    const bottomThumb = frames[14].bodyHands[58];
    const repositionThumb = frames[20].bodyHands[58];
    const barStartThumb = frames[26].bodyHands[58];
    const barMidThumb = frames[31].bodyHands[58];
    const barEndThumb = frames[36].bodyHands[58];
    const releaseThumb = frames[45].bodyHands[58];

    // Stroke 1: vertical downward on center forehead (~7.2 cm, starting high on upper forehead).
    expect(topThumb[0]).toBeCloseTo(0.501, 3);
    expect(topThumb[1]).toBeLessThanOrEqual(0.312);
    expect(bottomThumb[0]).toBeCloseTo(0.501, 3);
    expect(bottomThumb[1] - topThumb[1]).toBeGreaterThan(0.07);
    expect(midVertThumb[2]).toBeLessThan(topThumb[2]);

    // Reposition lifts cleanly forward off the skin before drawing the crossbar.
    expect(repositionThumb[2]).toBeLessThan(bottomThumb[2] - 0.014);

    // Stroke 2: horizontal crossbar (~7.5 cm) swept from screen-right to screen-left across midpoint.
    expect(barStartThumb[1]).toBeCloseTo(barEndThumb[1], 3);
    expect(barStartThumb[1]).toBeGreaterThan(topThumb[1]);
    expect(barStartThumb[1]).toBeLessThan(bottomThumb[1]);
    expect(barStartThumb[0] - barEndThumb[0]).toBeGreaterThan(0.072);
    expect(barMidThumb[2]).toBeLessThan(barStartThumb[2]);

    // Smooth forward release after completing the cross.
    expect(releaseThumb[2]).toBeLessThan(barEndThumb[2] - 0.02);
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

  it('keeps the left arm resting beside the hip and resolves speech aliases domingo/domingos', () => {
    motion.frames.forEach((frame: MotionFrame) => {
      expect(frame.bodyHands[15][1]).toBeGreaterThan(frame.bodyHands[23][1]);
      expect(frame.bodyHands[15][0]).toBeGreaterThan(frame.bodyHands[23][0]);
    });
    expect(motion.authoring).toMatchObject({referencePage: 133, referencePdfPage: 185});
    expect(motion.authoring.signWritingReference).toMatchObject({referencePage: 37, referencePdfPage: 51});
    const plan = resolveInstalledSignPlan('los domingos empezamos a entrenar', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['DOMINGO']);
  });
});
