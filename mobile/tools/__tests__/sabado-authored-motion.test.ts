import fs from 'node:fs';
import path from 'node:path';
import {auditCapturedHandTracking} from '../../src/services/CapturedHandTrackingQuality';
import type {MotionFrame} from '../../src/services/CompactSignMotion';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'sabado.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'sabado.motion.json'), 'utf8'));
const {buildMotion} = require('../generate-sabado-motion-draft.cjs');

const frames = motion.frames as MotionFrame[];
const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));

describe('Authored SÁBADO draft (INSOR page 133 / PDF page 185)', () => {
  it('rebuilds deterministic v2 frames without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(46);
    expect(motion.publicationReview.status).toBe('draft');
    expect(frames.every(frame => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('raises an open palm beside the face with three extended, spread fingers', () => {
    frames.forEach(({bodyHands}) => {
      const hand = bodyHands.slice(54, 75);
      // Straightness, not length: the pinky is shorter than the other fingers.
      [5, 13, 17].forEach(base => {
        const fingerLength = [0, 1, 2].reduce((sum, i) => sum + distance(hand[base + i], hand[base + i + 1]), 0);
        expect(distance(hand[base + 3], hand[base]) / fingerLength).toBeGreaterThan(0.95);
        expect(hand[base + 3][1]).toBeLessThan(hand[0][1] - 0.1);
      });
      expect(hand[8][0] - hand[16][0]).toBeGreaterThan(0.03);
      expect(hand[16][0] - hand[20][0]).toBeGreaterThan(0.03);
      expect(bodyHands[16][0]).toBeLessThan(bodyHands[12][0]);
    });
  });

  it('taps the middle finger and thumb pads three times, opening in between, with a still arm', () => {
    const gaps = frames.map(({bodyHands}) => distance(bodyHands[58], bodyHands[66]));
    const closures = gaps.filter((gap, index) => index > 0 && gap < 0.02 && gaps[index - 1] >= 0.02);
    expect(closures).toHaveLength(3);
    recipe.timeline.filter((key: {pinch: number}) => key.pinch === 0).forEach((key: {ms: number}) => {
      expect(gaps[Math.round((key.ms * recipe.fps) / 1000)]).toBeGreaterThan(0.05);
    });
    frames.forEach(({bodyHands}) => {
      expect(bodyHands[14]).toEqual(frames[0].bodyHands[14]);
      expect(bodyHands[16]).toEqual(frames[0].bodyHands[16]);
    });
  });

  it('keeps arm lengths constant and moves without jumps', () => {
    frames.forEach(({bodyHands}) => {
      expect(distance(bodyHands[12], bodyHands[14])).toBeCloseTo(recipe.arm.upperArm, 3);
      expect(distance(bodyHands[14], bodyHands[16])).toBeCloseTo(recipe.arm.forearm, 3);
    });
    const tips = frames.map(frame => frame.bodyHands[62]);
    expect(Math.max(...tips.slice(1).map((tip, index) => distance(tip, tips[index])))).toBeLessThan(0.05);
  });

  it('passes hand tracking checks and resolves the speech alias', () => {
    const tracking = auditCapturedHandTracking(frames.map(frame => frame.bodyHands.slice(54, 75)));
    expect(tracking.palmOrientationFlipFrames).toEqual([]);
    expect(tracking.palmCollapseFrames).toEqual([]);
    expect(tracking.phalanxOutlierFrames).toEqual([]);
    const plan = resolveInstalledSignPlan('sábado', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['SÁBADO']);
  });
});
