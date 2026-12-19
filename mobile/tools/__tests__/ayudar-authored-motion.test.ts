import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/courtesy');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'ayudar.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'ayudar.motion.json'), 'utf8'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-ayudar-motion-draft.cjs');

describe('Authored AYUDAR draft', () => {
  it('rebuilds deterministically and parses without invented facial capture', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(55);
    expect(motion.frames.every((frame: MotionFrame) => frame.face.flat().every(value => value === 0))).toBe(true);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(243);
  });

  it('moves both hands forward together while maintaining their relative position', () => {
    const frames = motion.frames as MotionFrame[];
    const start = frames[12];
    const finish = frames[33];
    for (const wrist of [15, 16]) {
      expect(finish.bodyHands[wrist][2]).toBeCloseTo(start.bodyHands[wrist][2] - 0.22);
    }
    for (let index = 12; index <= 33; index++) {
      const pose = frames[index];
      pose.bodyHands[15].forEach((value, axis) => {
        expect(value - pose.bodyHands[16][axis]).toBeCloseTo(start.bodyHands[15][axis] - start.bodyHands[16][axis], 4);
      });
    }
    expect(motion.avatarProfile).toMatchObject({
      forceTwoHands: true, rigRightHandShape: 'thumb-up', rigLeftHandShape: 'open-palm',
      rigSynchronizedPalmApproach: true,
      rigInterHandContact: {movingSide: 'R', supportSide: 'L', snap: 1},
    });
    for (const hand of [33, 54]) {
      const size = (frame: MotionFrame) => Math.hypot(...frame.bodyHands[hand + 9]
        .map((value, axis) => value - frame.bodyHands[hand][axis]));
      expect(size(finish) / size(start)).toBeCloseTo(1.3, 3);
    }
  });
});
