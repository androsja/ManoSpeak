import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'algunos.motion.json'), 'utf8'));
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'algunos.authoring.json'), 'utf8'));
const {buildMotion} = require('../generate-algunos-motion-draft.cjs');

describe('Authored ALGUNOS draft (INSOR p.5 + owner stills)', () => {
  it('rebuilds a deterministic playable JSON draft with empty uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(motion.frames).toHaveLength(49);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(49);
    expect(
      motion.frames.every(
        (frame: MotionFrame) =>
          frame.bodyHands.length === 75
          && frame.face.length === 468
          && frame.face.flat().every((value: number) => value === 0)
          && frame.bodyHands.flat().every(Number.isFinite),
      ),
    ).toBe(true);
    expect(motion.frames[0]).toEqual(motion.frames[48]);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(5);
    expect(motion.authoring.referencePdfPage).toBe(57);
  });

  it('alternates both 1-handshape wrists and index fingers between UP and DOWN', () => {
    const profile = motion.avatarProfile;
    expect(profile.forceTwoHands).toBe(true);
    expect(profile.contactAnchor).toBe('none');

    // Frame 0: left wrist & index UP, right wrist & index DOWN
    const left0 = motion.frames[0].bodyHands[33] as number[];
    const leftTip0 = motion.frames[0].bodyHands[41] as number[];
    const right0 = motion.frames[0].bodyHands[54] as number[];
    const rightTip0 = motion.frames[0].bodyHands[62] as number[];
    expect(left0[1]).toBeLessThan(right0[1] - 0.08);
    expect(leftTip0[1]).toBeLessThan(left0[1] - 0.1);
    expect(rightTip0[1]).toBeGreaterThan(right0[1] + 0.1);

    // Frame 12 (400 ms): opposite phase — right UP, left DOWN
    const left12 = motion.frames[12].bodyHands[33] as number[];
    const leftTip12 = motion.frames[12].bodyHands[41] as number[];
    const right12 = motion.frames[12].bodyHands[54] as number[];
    const rightTip12 = motion.frames[12].bodyHands[62] as number[];
    expect(right12[1]).toBeLessThan(left12[1] - 0.08);
    expect(rightTip12[1]).toBeLessThan(right12[1] - 0.1);
    expect(leftTip12[1]).toBeGreaterThan(left12[1] + 0.1);

    // Index finger extended (~0.17 from wrist to tip) on both hands
    const rightReach = Math.hypot(
      rightTip0[0] - right0[0],
      rightTip0[1] - right0[1],
      rightTip0[2] - right0[2],
    );
    const leftReach = Math.hypot(
      leftTip0[0] - left0[0],
      leftTip0[1] - left0[1],
      leftTip0[2] - left0[2],
    );
    expect(rightReach).toBeGreaterThan(0.15);
    expect(leftReach).toBeGreaterThan(0.15);
  });
});
