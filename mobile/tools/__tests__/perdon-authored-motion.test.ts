import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/courtesy');
const recipe = JSON.parse(
  fs.readFileSync(path.join(directory, 'perdon.authoring.json'), 'utf8'),
);
const motion = JSON.parse(
  fs.readFileSync(path.join(directory, 'perdon.motion.json'), 'utf8'),
);
const {buildMotion} = require('../generate-perdon-motion-draft.cjs');

describe('Authored PERDÓN draft (INSOR p.491 PEDIR-PERDÓN)', () => {
  it('rebuilds a deterministic playable JSON draft with empty uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(motion.frames).toHaveLength(66);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(66);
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
    expect(motion.authoring.referencePage).toBe(491);
    expect(motion.authoring.referencePdfPage).toBe(543);
  });

  it('brushes fingertips three times forward-away and back with E->O mouthing and sad markers', () => {
    const profile = motion.avatarProfile;
    expect(profile.forceTwoHands).toBe(true);

    const startRight = motion.frames[0].bodyHands[54] as number[];
    const forward1 = motion.frames[13].bodyHands[54] as number[];
    const return1 = motion.frames[21].bodyHands[54] as number[];
    const forward2 = motion.frames[29].bodyHands[54] as number[];
    const return2 = motion.frames[37].bodyHands[54] as number[];
    const forward3 = motion.frames[45].bodyHands[54] as number[];

    // Moves clearly forward (-z) and outward (-x) away from the left hand three times
    expect(forward1[2]).toBeLessThan(startRight[2] - 0.18);
    expect(return1[2]).toBeGreaterThan(forward1[2] + 0.18);
    expect(forward2[2]).toBeLessThan(return1[2] - 0.18);
    expect(return2[2]).toBeGreaterThan(forward2[2] + 0.18);
    expect(forward3[2]).toBeLessThan(return2[2] - 0.18);

    // Left palm faces UPWARD: cross(leftForward, leftAcross)[1] < 0
    const left0 = motion.frames[0].bodyHands[33] as number[];
    const leftMiddleMcp = motion.frames[0].bodyHands[42] as number[];
    const leftIndexMcp = motion.frames[0].bodyHands[38] as number[];
    const leftPinkyMcp = motion.frames[0].bodyHands[50] as number[];
    const lf = leftMiddleMcp.map((v, i) => v - left0[i]);
    const la = leftIndexMcp.map((v, i) => v - leftPinkyMcp[i]);
    const leftPalmY = lf[2] * la[0] - lf[0] * la[2];
    expect(leftPalmY).toBeLessThan(0);

    // Right fingertips meet left fingertips at the same height
    expect(startRight[1]).toBeLessThanOrEqual(left0[1]);

    // E -> O mouthing ("pErdOn") + compungida inner-brow lift + tilted head
    const eKey = profile.rigHandKeyframes.find((kf: {frame: number}) => kf.frame === 10);
    expect(eKey).toMatchObject({smile: 0.12, mouthOpening: 0.38, mouthPucker: 0.15});
    const oKey = profile.rigHandKeyframes.find((kf: {frame: number}) => kf.frame === 53);
    expect(oKey).toMatchObject({
      smile: 0,
      mouthOpening: 0.32,
      mouthPucker: 0.85,
      browRaise: 0.65,
      eyeWidening: -0.35,
    });
    expect(motion.frames[13].headOrientation.roll).toBeGreaterThan(0.15);
  });
});
