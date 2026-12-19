import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'abril.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'abril.motion.json'), 'utf8'));
const {buildMotion} = require('../generate-abril-motion-draft.cjs');

function distance(a: number[], b: number[]): number {
  return Math.hypot(...a.map((value, axis) => value - b[axis]));
}

function palmCenter(landmarks: number[][], handStart: number): number[] {
  const wrist = landmarks[handStart];
  const middleMcp = landmarks[handStart + 9];
  return wrist.map((value, axis) => value + (middleMcp[axis] - value) * 0.6);
}

describe('Authored ABRIL draft (INSOR page 136 / PDF page 188)', () => {
  it('rebuilds a runtime-compatible draft with uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(73);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(136);
    expect(motion.authoring.referencePdfPage).toBe(188);
    expect(motion.avatarProfile.forceTwoHands).toBe(true);
    expect(motion.avatarProfile.rigLeftPalmScaleMin).toBe(1);
    expect(motion.avatarProfile.rigRightPalmScaleMin).toBe(1);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('bends only the active middle finger to touch the opposite palm while other fingers stay upright', () => {
    expect(recipe.taps.map((tap: {activeHand: string}) => tap.activeHand))
      .toEqual(['right', 'left', 'right', 'left']);

    const readyLandmarks = motion.frames[6].bodyHands;
    const readyGap = distance(readyLandmarks[66], palmCenter(readyLandmarks, 33));
    expect(readyGap).toBeGreaterThan(0.18);

    for (const tap of recipe.taps) {
      const frame = Math.round((tap.ms * recipe.fps) / 1000);
      const landmarks = motion.frames[frame].bodyHands;
      const activeHandStart = tap.activeHand === 'right' ? 54 : 33;
      const supportHandStart = tap.activeHand === 'right' ? 33 : 54;

      const middleFingertip = landmarks[activeHandStart + 12];
      const targetPalm = palmCenter(landmarks, supportHandStart);
      expect(Math.hypot(middleFingertip[0] - targetPalm[0], middleFingertip[1] - targetPalm[1])).toBeLessThan(0.06);
      expect(distance(middleFingertip, targetPalm)).toBeLessThan(0.08);

      // Extended index and ring fingertips remain elevated above the active wrist.
      const activeWristY = landmarks[activeHandStart][1];
      expect(landmarks[activeHandStart + 8][1]).toBeLessThan(activeWristY - 0.12);
      expect(landmarks[activeHandStart + 16][1]).toBeLessThan(activeWristY - 0.12);
      // Bent middle fingertip drops horizontally near the MCP height.
      expect(middleFingertip[1]).toBeGreaterThan(landmarks[activeHandStart + 8][1] + 0.08);
    }

    expect(motion.frames[72].bodyHands[15]).toEqual(motion.frames[0].bodyHands[15]);
    expect(motion.frames[72].bodyHands[16]).toEqual(motion.frames[0].bodyHands[16]);

    const releaseLandmarks = motion.frames[21].bodyHands;
    expect(distance(releaseLandmarks[66], palmCenter(releaseLandmarks, 33))).toBeGreaterThan(0.18);
  });
});
