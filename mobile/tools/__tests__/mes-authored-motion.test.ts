import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const readJson = (file: string) => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
const recipe = readJson('mes.authoring.json');
const motion = readJson('mes.motion.json');
const {buildMotion} = require('../generate-mes-motion-draft.cjs');

function direction(from: number[], to: number[]): number[] {
  const vector = to.map((value, axis) => value - from[axis]);
  const length = Math.hypot(...vector);
  return vector.map(value => value / length);
}

function dot(a: number[], b: number[]): number {
  return a.reduce((sum, value, axis) => sum + value * b[axis], 0);
}

describe('Authored MES draft (INSOR page 148 / PDF page 200)', () => {
  it('rebuilds a runtime-compatible draft with uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(motion.frames.length);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(148);
    expect(motion.authoring.referencePdfPage).toBe(200);
    expect(motion.avatarProfile.forceTwoHands).toBe(true);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('keeps the index fingers at a right angle with the moving hand behind the upright index', () => {
    motion.frames.forEach(({bodyHands}: MotionFrame) => {
      const rightIndex = direction(bodyHands[59], bodyHands[62]);
      const leftIndex = direction(bodyHands[38], bodyHands[41]);
      expect(rightIndex[0]).toBeCloseTo(1, 3);
      expect(leftIndex[1]).toBeCloseTo(-1, 3);
      expect(dot(rightIndex, leftIndex)).toBeCloseTo(0, 3);
      // Positive z points away from the camera.
      expect(bodyHands[62][2]).toBeGreaterThan(bodyHands[41][2]);
    });
  });

  it('holds the starting contact, then slides only the dominant hand down', () => {
    const start = motion.frames[0].bodyHands;
    const hold = motion.frames[6].bodyHands;
    const end = motion.frames[motion.frames.length - 1].bodyHands;
    expect(hold[62]).toEqual(start[62]);
    expect(end[62][1] - start[62][1]).toBeCloseTo(0.1325, 4);
    expect(end[62][0]).toBeCloseTo(start[62][0], 4);
    expect(end.slice(33, 54)).toEqual(start.slice(33, 54));
  });

  it('reuses the owner-approved HERMANO handshape 1', () => {
    expect(recipe.handShape.rigFingerJoints).toEqual(readJson('hermano.authoring.json').handShape.rigFingerJoints);
  });
});
