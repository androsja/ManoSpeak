import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const readJson = (name: string) => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const recipe = readJson('hoy.authoring.json');
const motion = readJson('hoy.motion.json');
const {buildMotion} = require('../generate-hoy-motion-draft.cjs');

it('rebuilds a valid draft of the one-handed INSOR variant', () => {
  expect(buildMotion(recipe)).toEqual(motion);
  const {frames} = parseJsonMotionDocument(motion);
  expect(frames).toHaveLength(25);
  expect(motion.publicationReview.status).toBe('draft');
  expect(motion.authoring.referencePage).toBe(147);
  expect(motion.authoring.referencePdfPage).toBe(199);
  expect(motion.avatarProfile.activeHand).toBe('right');
  expect(motion.avatarProfile.forceTwoHands).toBe(false);
  expect(motion.avatarProfile.contactAnchor).toBe('none');
  expect(frames.every(frame => frame.face.every(point => point.every(value => value === 0)))).toBe(true);
});

it('holds the Y shape throughout a single downward stroke', () => {
  const {frames} = parseJsonMotionDocument(motion);
  const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));
  const start = frames[0].bodyHands;
  const finish = frames[6].bodyHands;

  expect(finish[54][1] - start[54][1]).toBeGreaterThan(0.11);
  expect(finish[54][1] - start[54][1]).toBeLessThan(0.15);
  expect(frames[3].bodyHands).toEqual(start);
  expect(frames.at(-1)?.bodyHands[54]).toEqual(finish[54]);
  frames.forEach(({bodyHands: points}, frame) => {
    expect(points.slice(33, 54)).toEqual(start.slice(33, 54));
    expect(points[58][0]).toBeLessThan(points[62][0] - 0.06);
    expect(points[74][0]).toBeGreaterThan(points[70][0] + 0.04);
    expect(distance(points[55], points[58])).toBeGreaterThan(0.11);
    expect(distance(points[71], points[74])).toBeGreaterThan(0.06);
    for (const root of [59, 63, 67]) {
      expect(distance(points[root], points[root + 3])).toBeLessThan(0.05);
    }
    if (frame > 0) expect(points[54][1]).toBeGreaterThanOrEqual(frames[frame - 1].bodyHands[54][1]);
  });
});
