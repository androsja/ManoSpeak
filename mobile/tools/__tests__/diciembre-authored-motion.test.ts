import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'diciembre.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'diciembre.motion.json'), 'utf8'));
const {buildMotion} = require('../generate-diciembre-motion-draft.cjs');

function distance(a: number[], b: number[]): number {
  return Math.hypot(...a.map((value, axis) => value - b[axis]));
}

describe('Authored DICIEMBRE draft (INSOR page 139 / PDF page 191)', () => {
  it('rebuilds a runtime-compatible draft with uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(27);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(139);
    expect(motion.authoring.referencePdfPage).toBe(191);
    expect(motion.avatarProfile.forceTwoHands).toBe(true);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('keeps both wrists joined palm to palm at the start and turns them forward without drifting apart', () => {
    const start = motion.frames[0].bodyHands;
    const end = motion.frames[motion.frames.length - 1].bodyHands;

    // Joined hands: the two wrists stay close together at the start of the sign.
    expect(distance(start[15], start[16])).toBeLessThan(0.2);
    // Both wrists move together, so the pair stays joined through the turn.
    expect(distance(end[15], end[16])).toBeLessThan(0.2);
    // Forward turn: the joined wrists move toward the viewer (negative z).
    expect(end[16][2]).toBeLessThan(start[16][2]);
  });
});
