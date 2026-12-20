import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/numbers');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'cero.authoring.json'), 'utf8'));
const {buildMotion} = require('../generate-cero-motion-draft.cjs');

function distance(a: number[], b: number[]): number {
  return Math.hypot(...a.map((value, axis) => value - b[axis]));
}

describe('Authored CERO draft (Calderón & León Corredor 2016, PDF page 96)', () => {
  it('rebuilds a runtime-compatible draft with uncaptured face landmarks', () => {
    const motion = JSON.parse(fs.readFileSync(path.join(directory, 'cero.motion.json'), 'utf8'));
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(37);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(96);
    expect(motion.authoring.referencePdfPage).toBe(96);
    expect(motion.avatarProfile.activeHand).toBe('right');
    expect(motion.avatarProfile.forceTwoHands).toBe(false);
    expect(motion.avatarProfile.rigRightPalmScaleMin).toBe(1);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('transitions from an open hand at frame 0 into a model-proportioned O-ring', () => {
    const motion = JSON.parse(fs.readFileSync(path.join(directory, 'cero.motion.json'), 'utf8'));
    const startLandmarks = motion.frames[0].bodyHands;
    expect(distance(startLandmarks[54 + 4], startLandmarks[54 + 8])).toBeGreaterThan(0.08);

    const heldLandmarks = motion.frames[15].bodyHands;
    const rightWrist = heldLandmarks[54];
    const thumbTip = heldLandmarks[54 + 4];
    const indexPip = heldLandmarks[54 + 6];
    const indexTip = heldLandmarks[54 + 8];

    // Thumb and index fingertips touch cleanly to close the O loop.
    expect(distance(thumbTip, indexTip)).toBeLessThan(0.01);

    // Index PIP arches higher than the wrist and farther back than the fingertip.
    expect(indexPip[1]).toBeLessThan(rightWrist[1] - 0.1);
    expect(indexTip[2]).toBeLessThan(indexPip[2]);
  });
});
