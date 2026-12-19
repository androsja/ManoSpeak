import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'mas-o-menos.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'mas-o-menos.motion.json'), 'utf8'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-mas-o-menos-motion-draft.cjs');

describe('Authored MÁS O MENOS draft (INSOR page 476)', () => {
  const parsed = parseJsonMotionDocument(motion);

  it('rebuilds a playable single hand draft with authored head orientation', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.avatarProfile).toMatchObject({activeHand: 'right', forceTwoHands: false});
    expect(parsed.frames).toHaveLength(46);
    expect(parsed.frames.every(frame => frame.face.every(point => point.every(value => value === 0)))).toBe(true);
  });

  it('keeps both arms and the rotation axis fixed throughout the motion', () => {
    expect(motion.authoring.strokes).toHaveLength(3);
    for (const frame of parsed.frames) {
      expect(frame.bodyHands.slice(0, 55)).toEqual(parsed.frames[0].bodyHands.slice(0, 55));
      expect(frame.bodyHands[16]).toEqual(frame.bodyHands[54]);
    }
  });

  it('alternates palm up and palm down through half turns and returns to the initial pose', () => {
    const palmNormal = (frame: number) => {
      const points = parsed.frames[frame].bodyHands;
      const across = points[59].map((value, axis) => value - points[71][axis]);
      const forward = points[63].map((value, axis) => value - points[54][axis]);
      const normal = [
        across[1] * forward[2] - across[2] * forward[1],
        across[2] * forward[0] - across[0] * forward[2],
        across[0] * forward[1] - across[1] * forward[0],
      ];
      return normal.map(value => value / Math.hypot(...normal));
    };
    expect(palmNormal(10)[1]).toBeLessThan(-0.9);
    expect(palmNormal(20)[1]).toBeGreaterThan(0.9);
    expect(palmNormal(30)[1]).toBeLessThan(-0.9);
    expect(palmNormal(40)[1]).toBeGreaterThan(0.9);
    expect(parsed.frames[45].bodyHands).toEqual(parsed.frames[0].bodyHands);
  });

  it('preserves the open hand geometry and forward fingertips during rotation', () => {
    const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));
    const initial = parsed.frames[0].bodyHands.slice(54, 75);
    const direction = recipe.fixedPose.rightDirection as number[];
    const axisLength = Math.hypot(...direction);
    const axis = direction.map(value => value / axisLength);
    expect(initial[4][1]).toBeLessThan(initial[20][1]);
    for (const frame of parsed.frames) {
      const hand = frame.bodyHands.slice(54, 75);
      for (let first = 0; first < hand.length; first += 1) {
        for (let second = first + 1; second < hand.length; second += 1) {
          expect(distance(hand[first], hand[second])).toBeCloseTo(distance(initial[first], initial[second]), 6);
        }
      }
      for (const tip of [8, 12, 16, 20]) {
        const projection = axis.reduce((sum, value, dimension) => sum
          + value * (hand[tip][dimension] - hand[0][dimension]), 0);
        expect(projection).toBeGreaterThan(0.12);
      }
    }
    expect(parsed.frames[0].headOrientation?.roll).toBe(0);
    expect(parsed.frames[21].headOrientation?.roll).toBeCloseTo(0.13);
    expect(parsed.frames[45].headOrientation?.roll).toBe(0);
  });
});
