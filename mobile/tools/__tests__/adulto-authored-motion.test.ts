import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'adulto.motion.json'), 'utf8'));
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'adulto.authoring.json'), 'utf8'));
const {buildMotion} = require('../generate-adulto-motion-draft.cjs');

describe('Authored ADULTO draft (INSOR p.5 + owner stills)', () => {
  it('rebuilds a deterministic playable JSON draft with empty uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(motion.frames).toHaveLength(31);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(31);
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
    expect(motion.authoring.referencePage).toBe(5);
    expect(motion.authoring.referencePdfPage).toBe(57);
  });

  it('starts anchored on the cheek then rises upward at ~95-100 degrees after clearing the cheek', () => {
    const profile = motion.avatarProfile;
    expect(profile.activeHand).toBe('right');
    expect(profile.forceTwoHands).toBe(false);
    expect(profile.contactAnchor).toBe('cheek');
    expect(profile.contactStartFrame).toBe(0);
    expect(profile.rigContactUseAvatarAnchor).toBe(true);
    expect(profile.rigContactLandmark).toBe(6);

    const startWrist = motion.frames[0].bodyHands[54] as number[];
    const midWrist = motion.frames[11].bodyHands[54] as number[];
    const endWrist = motion.frames[18].bodyHands[54] as number[];

    // Hugs cheek up to frame 11, then rises strongly upward (~95-100 deg, slightly outward/forward)
    expect(Math.abs(midWrist[0] - startWrist[0])).toBeLessThan(0.05);
    expect(endWrist[1]).toBeLessThan(startWrist[1] - 0.22);
    expect(endWrist[0]).toBeLessThan(midWrist[0] - 0.02);
    expect(endWrist[2]).toBeLessThan(midWrist[2] - 0.01);

    // Thumb stays extended upward
    const thumbTip = motion.frames[0].bodyHands[58] as number[];
    const wristToThumb = Math.hypot(
      thumbTip[0] - startWrist[0],
      thumbTip[1] - startWrist[1],
      thumbTip[2] - startWrist[2],
    );
    expect(wristToThumb).toBeGreaterThan(0.1);
  });
});
