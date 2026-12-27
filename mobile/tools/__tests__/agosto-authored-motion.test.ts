import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {riggedFacialEditAtFrame} from '../../src/services/AvatarMotionPresentation';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'agosto.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'agosto.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-agosto-motion-draft.cjs');

describe('Authored AGOSTO draft (INSOR page 137 / PDF page 189)', () => {
  it('rebuilds deterministic v2 frames and leaves uncaptured face landmarks at zero', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(49);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(137);
    expect(motion.authoring.referencePdfPage).toBe(189);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('keeps a forward-facing compact A handshape through short lateral movements', () => {
    const frames = motion.frames as MotionFrame[];
    const wristXs = frames.map(frame => frame.bodyHands[16][0]);
    const elbowXs = frames.map(frame => frame.bodyHands[14][0]);
    const maxX = Math.max(...wristXs);
    const minX = Math.min(...wristXs);
    const elbowRange = Math.max(...elbowXs) - Math.min(...elbowXs);
    expect(maxX - minX).toBeGreaterThan(0.06);
    expect(maxX - minX).toBeLessThan(0.07);
    for (const [rightFrame, leftFrame] of [[12, 18], [24, 30], [36, 42]]) {
      expect(wristXs[rightFrame] - wristXs[leftFrame]).toBeGreaterThan(0.06);
    }
    expect(wristXs[48]).toBeCloseTo(wristXs[0], 5);
    expect(elbowRange).toBeCloseTo(0.01, 5);
    expect(elbowRange).toBeLessThan((maxX - minX) * 0.2);
    frames.forEach(frame => {
      expect(Math.abs(frame.bodyHands[16][0] - frame.bodyHands[14][0])).toBeLessThan(0.03);
      expect(Math.abs(frame.bodyHands[16][2] - frame.bodyHands[14][2])).toBeCloseTo(0, 5);
    });
    expect(wristXs[0]).toBeCloseTo(wristXs[frames.length - 1], 5);

    for (const frame of frames) {
      const hand = frame.bodyHands;
      const across = hand[59].map((value, axis) => value - hand[71][axis]);
      const forward = hand[63].map((value, axis) => value - hand[54][axis]);
      const palmNormal = [
        across[1] * forward[2] - across[2] * forward[1],
        across[2] * forward[0] - across[0] * forward[2],
        across[0] * forward[1] - across[1] * forward[0],
      ];
      const normalLength = Math.hypot(...palmNormal);
      expect(palmNormal[2] / normalLength).toBeLessThan(-0.98);
      const thumbTip = hand[58];
      const indexBase = hand[59];
      expect(thumbTip[1] - indexBase[1]).toBeGreaterThan(0);
      expect(thumbTip[1] - indexBase[1]).toBeLessThan(0.05);
      expect(thumbTip[0] - indexBase[0]).toBeGreaterThan(0.07);
      expect(thumbTip[0] - indexBase[0]).toBeLessThan(0.10);
      expect(thumbTip[2]).toBeLessThan(indexBase[2] - 0.07);
      for (const base of [59, 63, 67, 71]) {
        const tip = hand[base + 3];
        const wrist = hand[54];
        expect(Math.hypot(...tip.map((value, axis) => value - wrist[axis])))
          .toBeLessThan(Math.hypot(...hand[base].map((value, axis) => value - wrist[axis])));
      }
      expect(frame.bodyHands[15][1]).toBeGreaterThan(frame.bodyHands[23][1]);
    }

    expect(motion.avatarProfile.activeHand).toBe('right');
    expect(motion.avatarProfile.forceTwoHands).toBe(false);
    expect(motion.avatarProfile.rigRightHandShape).toBe('captured');
    expect(motion.avatarProfile.rigRightPalmScaleMin).toBe(1);
    expect(motion.avatarProfile.rigRightPalmScaleMax).toBe(1);
    expect(motion.avatarProfile.rigRightForearmFollowUpperArmRoll).toBe(true);
    expect(motion.avatarProfile.rigRightFingerStates).toBeUndefined();
    expect(motion.avatarProfile.rigRightThumbExtension).toBeUndefined();
    expect(riggedFacialEditAtFrame(motion.avatarProfile.rigHandKeyframes, 20)).toMatchObject({
      mouthPucker: 0.6,
      mouthOpening: 0.16,
    });
    expect(riggedFacialEditAtFrame(motion.avatarProfile.rigHandKeyframes, 48)).toMatchObject({
      mouthPucker: 0,
      mouthOpening: 0,
    });
  });

  it('resolves the speech alias agosto to AGOSTO', () => {
    const plan = resolveInstalledSignPlan('agosto', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['AGOSTO']);
  });
});
