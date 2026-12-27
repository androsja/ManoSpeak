import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'tarde.motion.json'), 'utf8'));
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'tarde.authoring.json'), 'utf8'));
const {buildMotion} = require('../generate-tarde-motion-draft.cjs');

describe('Authored TARDE draft (INSOR p.152)', () => {
  it('rebuilds a deterministic playable JSON draft with empty uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(motion.frames).toHaveLength(37);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(37);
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
    expect(motion.authoring.referencePage).toBe(152);
    expect(motion.authoring.referencePdfPage).toBe(204);
  });

  it('touches the left wrist with the bent right middle finger then moves forward and down', () => {
    const profile = motion.avatarProfile;
    expect(profile.forceTwoHands).toBe(true);
    expect(profile.rigInterHandContact).toMatchObject({
      movingSide: 'R',
      movingLandmarks: [12],
      supportSide: 'L',
      supportLandmarks: [0],
      startFrame: 0,
      endFrame: 8,
    });

    const startRight = motion.frames[0].bodyHands[54] as number[];
    const midRight = motion.frames[12].bodyHands[54] as number[];
    const endRight = motion.frames[23].bodyHands[54] as number[];

    // Right hand clears forward (-z) past the left hand by frame 12, then drops downward (+y)
    expect(midRight[2]).toBeLessThan(-0.4);
    expect(endRight[1]).toBeGreaterThan(startRight[1] + 0.2);
    expect(endRight[2]).toBeLessThan(startRight[2] - 0.1);

    // Disappointment non-manual markers: downturned mouth corners, pressed lips, head roll
    const endKey = profile.rigHandKeyframes.find((kf: {frame: number}) => kf.frame === 23);
    expect(endKey).toMatchObject({
      smile: -0.45,
      mouthPucker: 0.25,
      eyeWidening: -0.2,
      browRaise: -0.22,
    });
    expect(motion.frames[23].headOrientation.roll).toBeGreaterThan(0.05);
  });
});
