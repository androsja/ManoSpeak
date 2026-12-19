import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
const recipe = read('entender.authoring.json');
const motion = read('entender.motion.json');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-entender-motion-draft.cjs');

const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));

it('rebuilds the 56-frame draft with the documented references and no captured face landmarks', () => {
  expect(buildMotion(recipe)).toEqual(motion);
  const {frames} = parseJsonMotionDocument(motion);
  expect(frames).toHaveLength(56);
  expect(motion.publicationReview.status).toBe('draft');
  expect(motion.authoring.referencePage).toBe(118);
  expect(motion.authoring.referencePdfPage).toBe(170);
  expect(frames.every(frame => frame.face.flat().every(value => value === 0))).toBe(true);
});

it('raises the index three times and refolds it twice with the wrist and other fingers fixed', () => {
  const frames = motion.frames as MotionFrame[];
  const closed = frames[0].bodyHands;
  const raised = frames[13].bodyHands;
  const indexKnuckle = raised[59];
  const littleKnuckle = raised[71];
  expect(indexKnuckle[0]).toBeLessThan(littleKnuckle[0]);
  expect(indexKnuckle[2] - littleKnuckle[2]).toBeGreaterThan(littleKnuckle[0] - indexKnuckle[0]);
  const lifts = [[8, 13], [23, 28], [38, 43]];
  expect(motion.authoring.strokes).toHaveLength(lifts.length);
  for (const [start, end] of lifts) {
    expect(frames[start].bodyHands).toEqual(closed);
    expect(frames[end].bodyHands).toEqual(raised);
    expect(frames[end].bodyHands[62][1]).toBeLessThan(frames[start].bodyHands[62][1] - 0.1);
  }
  for (const [start, end] of [[16, 21], [31, 36]]) {
    expect(frames[start].bodyHands).toEqual(raised);
    expect(frames[end].bodyHands).toEqual(closed);
  }
  for (const {bodyHands} of frames) {
    expect(bodyHands.slice(0, 60)).toEqual(closed.slice(0, 60));
    expect(bodyHands.slice(63)).toEqual(closed.slice(63));
    for (const joint of [60, 61, 62]) {
      expect(distance(bodyHands[joint - 1], bodyHands[joint]))
        .toBeCloseTo(distance(closed[joint - 1], closed[joint]), 4);
    }
  }
  for (const tip of [66, 70, 74]) {
    expect(raised[tip][1]).toBeGreaterThan(raised[tip - 3][1] + 0.02);
  }
  expect(frames.at(-1)?.bodyHands).toEqual(raised);
});
