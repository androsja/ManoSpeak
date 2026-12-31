import fs from 'node:fs';
import path from 'node:path';
import {auditCapturedHandTracking} from '../../src/services/CapturedHandTrackingQuality';
import type {MotionFrame} from '../../src/services/CompactSignMotion';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'jueves.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'jueves.motion.json'), 'utf8'));
const {buildMotion} = require('../generate-jueves-motion-draft.cjs');

const frames = motion.frames as MotionFrame[];
const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));

describe('Authored JUEVES draft (INSOR page 132 / PDF page 184)', () => {
  it('rebuilds deterministic v2 frames without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(52);
    expect(motion.publicationReview.status).toBe('draft');
    expect(frames.every(frame => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('holds configuration Y with the thumb and pinky extended', () => {
    frames.forEach(frame => {
      const hand = frame.bodyHands.slice(54, 75);
      expect(distance(hand[20], hand[17])).toBeGreaterThan(0.06);
      expect(distance(hand[4], hand[5])).toBeGreaterThan(0.05);
      [[5, 8], [9, 12], [13, 16]].forEach(([base, tip]) => {
        expect(distance(hand[tip], hand[base])).toBeLessThan(0.055);
      });
    });
  });

  it('draws the pinky hook twice: down, inward, then up, with a nearly still elbow', () => {
    const at = (label: string) => {
      const key = recipe.timeline.find((entry: {label: string}) => entry.label === label);
      return frames[Math.round((key.ms * recipe.fps) / 1000)].bodyHands;
    };
    [1, 2].forEach(stroke => {
      const [outer, low, hook] = ['outer', 'low', 'hook'].map(name => at(`${name}-${stroke}`)[74]);
      expect(low[1]).toBeGreaterThan(outer[1] + 0.05);
      expect(low[0]).toBeGreaterThan(outer[0] + 0.05);
      expect(hook[0]).toBeGreaterThan(outer[0] + 0.1);
      expect(hook[1]).toBeLessThan(low[1] - 0.05);
    });
    const start = frames[0].bodyHands[14];
    frames.forEach(frame => expect(distance(frame.bodyHands[14], start)).toBeLessThan(0.05));
  });

  it('keeps arm lengths constant and moves without jumps', () => {
    frames.forEach(({bodyHands}) => {
      expect(distance(bodyHands[12], bodyHands[14])).toBeCloseTo(recipe.arm.upperArm, 3);
      expect(distance(bodyHands[14], bodyHands[16])).toBeCloseTo(recipe.arm.forearm, 3);
    });
    const tips = frames.map(frame => frame.bodyHands[74]);
    expect(Math.max(...tips.slice(1).map((tip, index) => distance(tip, tips[index])))).toBeLessThan(0.09);
  });

  it('passes hand tracking checks and resolves the speech alias', () => {
    const tracking = auditCapturedHandTracking(frames.map(frame => frame.bodyHands.slice(54, 75)));
    expect(tracking.palmOrientationFlipFrames).toEqual([]);
    expect(tracking.palmCollapseFrames).toEqual([]);
    expect(tracking.phalanxOutlierFrames).toEqual([]);
    const plan = resolveInstalledSignPlan('jueves', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['JUEVES']);
  });
});
