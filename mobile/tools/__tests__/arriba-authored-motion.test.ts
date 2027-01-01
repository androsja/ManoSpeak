import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import {riggedFacialEditAtFrame, riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'arriba.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'arriba.motion.json'), 'utf8'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-arriba-motion-draft.cjs');

describe('Authored ARRIBA draft (INSOR page 127 / PDF page 179)', () => {
  it('rebuilds deterministic frames with no captured face', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(53);
    expect(motion.frames.every((frame: MotionFrame) => frame.face.flat().every(value => value === 0)
      && frame.bodyHands.length === 75 && frame.bodyHands.flat().every(Number.isFinite))).toBe(true);
  });

  it("makes three short upward strokes in handshape '1' with the index tip up", () => {
    const wristY = motion.frames.map((frame: MotionFrame) => frame.bodyHands[16][1]);
    for (const [low, high] of [[4, 10], [15, 20], [25, 30]]) {
      const travel = wristY[low] - wristY[high];
      expect(travel).toBeGreaterThan(0.08);
      expect(travel).toBeLessThan(0.18);
    }
    for (let frame = 4; frame <= 37; frame++) {
      const hand = motion.frames[frame].bodyHands;
      expect(hand[62][1]).toBeLessThan(hand[59][1] - 0.1);
      // Palm forward: the right thumb side points toward the body midline.
      expect(hand[59][0]).toBeGreaterThan(hand[71][0]);
      const right = riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, frame).right;
      expect(right.fingerJoints.index).toEqual([0, 0, 0]);
      expect(right.fingerJoints.middle[1]).toBe(1);
    }
  });

  it('looks up toward the raised hand with closed, unsmiling lips', () => {
    const keyframes = motion.avatarProfile.rigHandKeyframes;
    const face = riggedFacialEditAtFrame(keyframes, 18);
    expect(motion.frames[18].headOrientation.pitch).toBeLessThan(-0.2);
    expect(face.eyePitch).toBeLessThan(-0.2);
    expect(face.eyeYaw).toBeLessThan(-0.2);
    expect([face.smile, face.mouthOpening, face.mouthPucker]).toEqual([0, 0, 0]);
    expect(riggedFacialEditAtFrame(keyframes, 52)).toMatchObject({eyeYaw: 0, eyePitch: 0, browRaise: 0});
  });

  it('starts with the index already raised, ends at rest and keeps the left hand still', () => {
    const first = motion.frames[0].bodyHands;
    const last = motion.frames[52].bodyHands;
    expect(first[16][1]).toBeLessThan(0.65);
    expect(first[62][1]).toBeLessThan(first[59][1] - 0.1);
    expect(last[16][1]).toBeGreaterThan(1.3);
    expect(motion.frames[20].bodyHands[15]).toEqual(first[15]);
  });

  it('resolves the spoken word to ARRIBA', () => {
    const plan = resolveInstalledSignPlan('arriba', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['ARRIBA']);
  });
});
