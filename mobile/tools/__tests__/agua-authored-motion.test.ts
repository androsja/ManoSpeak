import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/courtesy');
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'agua.motion.json'), 'utf8'));
const recipe = JSON.parse(
  fs.readFileSync(path.join(directory, 'agua.authoring.json'), 'utf8'),
);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-agua-motion-draft.cjs');

describe('Authored AGUA draft (INSOR p.58)', () => {
  it('rebuilds a playable JSON draft with uncaptured face landmarks left empty', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(motion.frames).toHaveLength(36);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(36);
    expect(
      motion.frames.every(
        (frame: MotionFrame) =>
          frame.bodyHands.length === 75
          && frame.face.length === 468
          && frame.face.flat().every((value: number) => value === 0)
          && frame.bodyHands.flat().every(Number.isFinite),
      ),
    ).toBe(true);
    expect(motion.frames[0]).toEqual(motion.frames[35]);
    expect(motion.publicationReview.status).toBe('draft');
  });

  it('keeps the thumb anchored during small forearm grinding oscillations', () => {
    const profile = motion.avatarProfile;
    expect(profile.activeHand).toBe('right');
    expect(profile.rigRightHandShape).toBe('thumb-up');
    expect(profile.contactAnchor).toBe('chin');
    expect(profile.rigContactUseAvatarAnchor).toBe(true);
    expect(profile.rigContactLandmark).toBe(recipe.rotation.pivotLandmark);
    expect(profile.rigContactWindows).toEqual(recipe.contactWindows);
    expect(recipe.rotation).toMatchObject({
      axis: 'forearm',
      startFrame: 0,
      endFrame: 35,
      oscillations: 3,
      amplitudeDegrees: 18,
    });

    const frames = motion.frames;
    const {startFrame, endFrame, pivotLandmark} = recipe.rotation;
    expect(endFrame).toBe(frames.length - 1);
    expect(frames.every(frame => frame.bodyHands[14].every((value, axis) => value === frames[0].bodyHands[14][axis]))).toBe(true);
    const pivot = frames[startFrame].bodyHands[54 + pivotLandmark] as number[];
    const wristPath = frames.slice(startFrame, endFrame + 1).map(frame => frame.bodyHands[54] as number[]);
    for (let frame = startFrame; frame <= endFrame; frame += 1) {
      expect(frames[frame].bodyHands[54 + pivotLandmark]).toEqual(pivot);
      expect(frames[frame].bodyHands[16]).toEqual(frames[frame].bodyHands[54]);
    }
    const startWrist = wristPath[0];
    const maxWristDisplacement = Math.max(...wristPath.map(point =>
      Math.hypot(...point.map((value, axis) => value - startWrist[axis]))));
    expect(maxWristDisplacement).toBeGreaterThan(0.02);
    expect(maxWristDisplacement).toBeLessThan(0.08);
    expect(frames[endFrame].bodyHands[54]).toEqual(frames[startFrame].bodyHands[54]);
    expect(frames[endFrame].bodyHands.slice(54, 75))
      .toEqual(frames[startFrame].bodyHands.slice(54, 75));
  });
});
