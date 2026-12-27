import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'llegar.motion.json'), 'utf8'));
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'llegar.authoring.json'), 'utf8'));
const {buildMotion} = require('../generate-llegar-motion-draft.cjs');

describe('Authored LLEGAR draft (owner 5-frame sequence)', () => {
  it('rebuilds a deterministic playable JSON draft with empty uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(motion.frames).toHaveLength(40);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(40);
    expect(
      motion.frames.every(
        (frame: MotionFrame) =>
          frame.bodyHands.length === 75
          && frame.face.length === 468
          && frame.face.flat().every((value: number) => value === 0)
          && frame.bodyHands.flat().every(Number.isFinite),
      ),
    ).toBe(true);
    expect(motion.publicationReview.status).toBe('draft');
  });

  it('arcs the right flat-5 hand onto the left palm with narrowed eyes, furrowed brows, and head nod', () => {
    const profile = motion.avatarProfile;
    expect(profile.forceTwoHands).toBe(true);
    expect(profile.rigInterHandContact).toMatchObject({
      movingSide: 'R',
      supportSide: 'L',
      startFrame: 25,
      endFrame: 38,
    });

    const startRight = motion.frames[0].bodyHands[54] as number[];
    const midRight = motion.frames[15].bodyHands[54] as number[];
    const endRight = motion.frames[26].bodyHands[54] as number[];
    const endLeft = motion.frames[26].bodyHands[33] as number[];

    // Right hand arcs forward at mid-stroke then lands ON TOP of the upward-facing left palm
    expect(midRight[2]).toBeLessThan(startRight[2] - 0.08);
    expect(endRight[1]).toBeLessThan(endLeft[1] - 0.02);
    expect(Math.hypot(endRight[0] - endLeft[0], endRight[1] - endLeft[1], endRight[2] - endLeft[2])).toBeLessThan(0.15);

    // Left palm faces UPWARD: cross(leftForward, leftAcross)[1] < -0.5
    const leftMiddleMcp = motion.frames[26].bodyHands[42] as number[];
    const leftIndexMcp = motion.frames[26].bodyHands[38] as number[];
    const leftPinkyMcp = motion.frames[26].bodyHands[50] as number[];
    const lf = leftMiddleMcp.map((v, i) => v - endLeft[i]);
    const la = leftIndexMcp.map((v, i) => v - leftPinkyMcp[i]);
    const leftPalmY = lf[2] * la[0] - lf[0] * la[2];
    expect(leftPalmY).toBeLessThan(0);

    // Non-manual markers: mouthing ("llegué" open -> closed), eye narrowing, brow lowering, head nod
    const mouthKey = profile.rigHandKeyframes.find((kf: {frame: number}) => kf.frame === 16);
    expect(mouthKey.mouthOpening).toBeGreaterThan(0.25);
    const arrivalKey = profile.rigHandKeyframes.find((kf: {frame: number}) => kf.frame === 26);
    expect(arrivalKey).toMatchObject({
      eyeWidening: -0.45,
      browRaise: -0.35,
      mouthPucker: 0.32,
    });
    expect(motion.frames[26].headOrientation.pitch).toBeGreaterThan(motion.frames[0].headOrientation.pitch + 0.1);
    expect(motion.frames[26].headOrientation.yaw).toBeGreaterThan(0.05);
  });
});
