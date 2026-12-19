import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const readJson = (name: string) => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
const recipe = readJson('antes.authoring.json');
const motion = readJson('antes.motion.json');
const {buildMotion} = require('../generate-antes-motion-draft.cjs');

it('rebuilds a valid two-handed draft with the documented reference poses', () => {
  expect(buildMotion(recipe)).toEqual(motion);
  const {frames} = parseJsonMotionDocument(motion);
  expect(frames).toHaveLength(43);
  expect(motion.publicationReview.status).toBe('draft');
  expect(motion.authoring.referencePage).toBe(142);
  expect(motion.authoring.referencePdfPage).toBe(194);
  expect(motion.authoring.referencePoseFrames.map(({frame}: {frame: number}) => frame)).toEqual([0, 7, 14, 18, 32]);
  expect(motion.avatarProfile.forceTwoHands).toBe(true);
  expect(frames.every(frame => frame.face.every(point => point.every(value => value === 0)))).toBe(true);
});

it('keeps the support arm steady while the right hand lifts and travels to the elbow', () => {
  const {frames} = parseJsonMotionDocument(motion);
  const start = frames[14].bodyHands;
  const end = frames[32].bodyHands;
  expect(start[13][0] - start[15][0]).toBeGreaterThan(0.3);
  expect(Math.abs(start[13][1] - start[15][1])).toBeLessThan(0.075);

  for (const {bodyHands: points} of frames.slice(14)) {
    expect(points[13]).toEqual(start[13]);
    expect(points.slice(33, 54)).toEqual(start.slice(33, 54));
  }

  expect(frames[18].bodyHands[16][1]).toBeLessThan(start[16][1] - 0.05);
  expect(frames[25].bodyHands[16][0]).toBeGreaterThan(frames[18].bodyHands[16][0]);
  expect(end[16][1]).toBeGreaterThan(frames[25].bodyHands[16][1] + 0.08);
  const elbow = end[13];
  const outerEdgeDistance = end.slice(71, 75).map(point => Math.hypot(point[0] - elbow[0], point[1] - elbow[1]));
  expect(Math.min(...outerEdgeDistance)).toBeLessThan(0.06);
  expect(frames.at(-1)?.bodyHands).toEqual(end);
});

it('aims the right fingers forward at preparation and uses the model-aligned thumbs', () => {
  const {frames} = parseJsonMotionDocument(motion);
  for (const frame of [4, 7, 14]) {
    const points = frames[frame].bodyHands;
    const forward = points[66].map((value, axis) => value - points[54][axis]);
    expect(-forward[2] / Math.hypot(...forward)).toBeGreaterThan(0.8);
  }
  expect(motion.avatarProfile.rigRightFingerStates.thumb).toBe('extended');
  expect(motion.avatarProfile.rigLeftFingerStates.thumb).toBe('extended');
  expect(motion.avatarProfile.rigLeftForearmFollowUpperArmRoll).toBe(true);
});
