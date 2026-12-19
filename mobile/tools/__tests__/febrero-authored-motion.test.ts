import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';
import {riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import {auditCapturedHandTracking} from '../../src/services/CapturedHandTrackingQuality';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'febrero.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'febrero.motion.json'), 'utf8'));
const {buildMotion} = require('../generate-febrero-motion-draft.cjs');

function palmNormalZ(frame: MotionFrame): number {
  const hand = frame.bodyHands.slice(54, 75);
  const across = hand[5].map((v, i) => v - hand[17][i]);
  const forward = hand[9].map((v, i) => v - hand[0][i]);
  const raw = [
    across[1] * forward[2] - across[2] * forward[1],
    across[2] * forward[0] - across[0] * forward[2],
    across[0] * forward[1] - across[1] * forward[0],
  ];
  return raw[2] / Math.hypot(...raw);
}

describe('Authored FEBRERO draft (INSOR page 135 / PDF page 187)', () => {
  it('rebuilds deterministic v2 frames and leaves uncaptured face landmarks at zero', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(43);
    expect(motion.publicationReview.status).toBe('draft');
    expect(recipe.status).toBe('draft');
    expect(motion.frames[0]).toEqual(motion.frames.at(-1));
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('moves laterally side-to-side with a forward-facing palm and zero axial twist', () => {
    const frames = motion.frames as MotionFrame[];
    const wristXs = frames.map(frame => frame.bodyHands[16][0]);
    expect(Math.min(...wristXs)).toBeCloseTo(0.245, 4);
    expect(Math.max(...wristXs)).toBeCloseTo(0.325, 4);
    // Initial 200 ms forward hold precedes the lateral oscillations.
    for (let frame = 0; frame <= 6; frame += 1) {
      expect(frames[frame].bodyHands[16]).toEqual(frames[0].bodyHands[16]);
    }
    // Three outer peaks and three inner peaks in lateral X.
    for (const outerFrame of [11, 21, 31]) {
      expect(frames[outerFrame].bodyHands[16][0]).toBeCloseTo(0.245, 4);
    }
    for (const innerFrame of [16, 26, 36]) {
      expect(frames[innerFrame].bodyHands[16][0]).toBeCloseTo(0.325, 4);
    }
    // Palm keeps facing forward without axial wrist/forearm rotation on its own axis.
    for (let frame = 0; frame < frames.length; frame += 1) {
      const pose = riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, frame).right;
      expect(pose.wristYaw).toBe(0);
      expect(pose.forearmAxialRollDegrees).toBe(0);
      expect(pose.wristPitch).toBe(0);
      expect(pose.wristRoll).toBe(0);
      expect(palmNormalZ(frames[frame])).toBeLessThan(-0.98);
    }
  });

  it('forms LSC F: straight upright index, curled middle/ring/pinky, and thumb against the index base', () => {
    const hand: MotionFrame['bodyHands'] = motion.frames[0].bodyHands.slice(54, 75);
    expect(hand[8][1]).toBeLessThan(hand[5][1] - 0.1);
    expect(Math.abs(hand[8][0] - hand[5][0])).toBeLessThan(0.01);
    [9, 13, 17].forEach(base => {
      expect(hand[base + 3][1]).toBeGreaterThan(hand[base + 1][1] + 0.02);
      expect(hand[base + 3][2]).toBeLessThan(hand[base][2] - 0.02);
    });
    const thumbTip = hand[4];
    expect(thumbTip[1]).toBeLessThan(hand[2][1] - 0.04);
    expect(thumbTip[1]).toBeLessThan(hand[5][1] - 0.02);
    expect(Math.abs(thumbTip[0] - hand[5][0])).toBeLessThan(0.015);
    expect(thumbTip[2]).toBeLessThan(hand[5][2] - 0.015);

    [1, 5, 9, 13, 17].forEach(base => {
      for (let joint = 0; joint < 3; joint += 1) {
        const length = Math.hypot(...hand[base + joint].map(
          (value, axis) => value - hand[base + joint + 1][axis],
        ));
        expect(length).toBeGreaterThan(0.015);
        expect(length).toBeLessThan(0.08);
      }
    });
    const tracking = auditCapturedHandTracking(motion.frames.map((frame: MotionFrame) => frame.bodyHands.slice(54, 75)));
    expect(tracking.palmOrientationFlipFrames).toEqual([]);
    expect(tracking.palmCollapseFrames).toEqual([]);
    expect(tracking.phalanxOutlierFrames).toEqual([]);
    expect(motion.avatarProfile.rigRightPalmScaleMin).toBe(1);
    expect(motion.avatarProfile.rigRightPalmScaleMax).toBe(1);
  });

  it('rests the left arm beside the hip and records INSOR citations', () => {
    motion.frames.forEach((frame: MotionFrame) => {
      expect(frame.bodyHands[15][1]).toBeGreaterThan(frame.bodyHands[23][1]);
      expect(frame.bodyHands[15][0]).toBeGreaterThan(frame.bodyHands[23][0]);
    });
    expect(motion.authoring).toMatchObject({referencePage: 135, referencePdfPage: 187});
    expect(motion.authoring.handshapeReference).toMatchObject({referencePage: 573, pdfPage: 625});
    expect(motion.authoring.visualReference).toContain('2026-12-02');
  });

  it('uses editable recipe values rather than hard-coded constants', () => {
    const shifted = JSON.parse(JSON.stringify(recipe));
    shifted.keyframes[2].rightWrist[0] -= 0.02;
    const rebuilt = buildMotion(shifted);
    expect(rebuilt.frames[11].bodyHands[16][0]).toBeCloseTo(0.225, 4);
    expect(motion.frames[11].bodyHands[16][0]).toBeCloseTo(0.245, 4);
  });
});
