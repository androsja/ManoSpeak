import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'anciano.motion.json'), 'utf8'));
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'anciano.authoring.json'), 'utf8'));
const {buildMotion} = require('../generate-anciano-motion-draft.cjs');

describe('Authored ANCIANO draft (INSOR p.6)', () => {
  it('rebuilds a deterministic playable JSON draft with empty uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(motion.frames).toHaveLength(42);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(42);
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
    expect(motion.authoring.referencePage).toBe(6);
    expect(motion.authoring.referencePdfPage).toBe(58);
  });

  it('descends from under the chin to mid-chest with short lateral undulations', () => {
    const profile = motion.avatarProfile;
    expect(profile.activeHand).toBe('right');
    expect(profile.forceTwoHands).toBe(false);

    const startWrist = motion.frames[0].bodyHands[54] as number[];
    const waveLeft1 = motion.frames[10].bodyHands[54] as number[];
    const waveRight1 = motion.frames[15].bodyHands[54] as number[];
    const endWrist = motion.frames[32].bodyHands[54] as number[];

    // Descends from under the chin to mid-chest
    expect(endWrist[1]).toBeGreaterThan(startWrist[1] + 0.22);

    // Exhibits short lateral undulations (left -> right)
    expect(waveLeft1[0]).toBeGreaterThan(startWrist[0] + 0.02);
    expect(waveRight1[0]).toBeLessThan(startWrist[0] - 0.02);
  });
});
