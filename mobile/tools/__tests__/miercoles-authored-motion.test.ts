import fs from 'node:fs';
import path from 'node:path';
import {auditCapturedHandTracking} from '../../src/services/CapturedHandTrackingQuality';
import type {MotionFrame} from '../../src/services/CompactSignMotion';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'miercoles.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'miercoles.motion.json'), 'utf8'));
const {buildMotion} = require('../generate-miercoles-motion-draft.cjs');

const frames = motion.frames as MotionFrame[];
const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));

describe('Authored MIÉRCOLES draft (INSOR page 132 / PDF page 184)', () => {
  it('rebuilds deterministic v2 frames without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(56);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.avatarProfile.activeHand).toBe('right');
    expect(frames.every(frame => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('holds configuration M with three fingers bent toward the palm and the pinky folded', () => {
    frames.forEach(frame => {
      const hand = frame.bodyHands.slice(54, 75);
      [[5, 8], [9, 12], [13, 16]].forEach(([base, tip]) => {
        expect(distance(hand[tip], hand[base])).toBeGreaterThan(0.08);
      });
      expect(distance(hand[20], hand[17])).toBeLessThan(0.055);
    });
  });

  it('rotates the wrist so the fingertips trace two circles: outer, low, neck, top', () => {
    const tip = (ms: number) => frames[Math.round((ms * recipe.fps) / 1000)].bodyHands[54 + 12];
    const keys = recipe.timeline as {ms: number; pose: string}[];
    const outerKeys = keys.map((key, index) => (key.pose === 'outer' ? index : -1)).filter(index => index >= 0);
    expect(outerKeys).toHaveLength(3);
    outerKeys.slice(0, 2).forEach(start => {
      const [outer, low, , neck, top] = keys.slice(start, start + 5).map(key => tip(key.ms));
      expect(low[1]).toBeGreaterThan(outer[1] + 0.02);
      expect(neck[0]).toBeGreaterThan(outer[0] + 0.1);
      expect(top[1]).toBeLessThan(low[1] - 0.1);
      // The outer point is nearest the viewer; the neck and top are nearest the body.
      expect(neck[2]).toBeGreaterThan(outer[2] + 0.05);
      expect(top[2]).toBeGreaterThan(outer[2] + 0.05);
    });
  });

  it('gathers speed and swings the fingers outward in the second circle', () => {
    const [first, second] = recipe.strokes;
    expect(second.toMs - second.fromMs).toBeLessThan(first.toMs - first.fromMs);
    // Angle between the back of the hand and the middle finger: smaller means more open.
    const bend = (ms: number) => {
      const hand = frames[Math.round((ms * recipe.fps) / 1000)].bodyHands.slice(54, 75);
      const back = hand[9].map((value, axis) => value - hand[0][axis]);
      const finger = hand[12].map((value, axis) => value - hand[9][axis]);
      return Math.acos(back.reduce((sum, value, axis) => sum + value * finger[axis], 0)
        / (Math.hypot(...back) * Math.hypot(...finger))) * (180 / Math.PI);
    };
    expect(bend(533)).toBeLessThan(bend(0) - 8);
    expect(bend(1060)).toBeLessThan(bend(533) - 12);
  });

  it('points the M straight down at the first low point and at the end', () => {
    [417, 1650, 1833].forEach(ms => {
      const hand = frames[Math.round((ms * recipe.fps) / 1000)].bodyHands.slice(54, 75);
      const finger = hand[12].map((value, axis) => value - hand[9][axis]);
      expect(finger[1] / Math.hypot(...finger)).toBeGreaterThan(0.95);
    });
  });

  it('moves smoothly without pauses inside the circles or jumps between frames', () => {
    const tips = frames.map(frame => frame.bodyHands[54 + 12]);
    const steps = tips.slice(1).map((point, index) => distance(point, tips[index]));
    expect(Math.max(...steps)).toBeLessThan(0.09);
    expect(Math.min(...steps.slice(8, 45))).toBeGreaterThan(0.005);
  });

  it('passes hand tracking checks and resolves the speech alias with or without accent', () => {
    const tracking = auditCapturedHandTracking(frames.map(frame => frame.bodyHands.slice(54, 75)));
    expect(tracking.palmOrientationFlipFrames).toEqual([]);
    expect(tracking.palmCollapseFrames).toEqual([]);
    expect(tracking.phalanxOutlierFrames).toEqual([]);
    ['miércoles', 'miercoles'].forEach(alias => {
      const plan = resolveInstalledSignPlan(alias, [recipe.releaseMetadata]);
      expect(plan.tokens.map(token => token.gloss)).toEqual(['MIÉRCOLES']);
    });
  });
});
