import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const drafts = path.resolve(__dirname, '../../assets/motions/drafts');
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(drafts, file), 'utf8'));
const recipe = read('conversation/tambien.authoring.json');
const motion = read('conversation/tambien.motion.json');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-tambien-motion-draft.cjs');

const delta = (a: number[], b: number[]) => a.map((value, axis) => value - b[axis]);
const dot = (a: number[], b: number[]) => a.reduce((sum, value, axis) => sum + value * b[axis], 0);

it('rebuilds a runtime-compatible draft with the cited dictionary and owner poses', () => {
  expect(buildMotion(recipe)).toEqual(motion);
  const {frames} = parseJsonMotionDocument(motion);
  expect(frames).toHaveLength(43);
  expect(motion.publicationReview.status).toBe('draft');
  expect(motion.authoring.referencePage).toBe(460);
  expect(motion.authoring.referencePdfPage).toBe(512);
  expect(motion.authoring.referencePoseFrames).toEqual([0, 12, 27]);
  expect(motion.avatarProfile.forceTwoHands).toBe(true);
  expect(frames.every(frame => frame.face.flat().every(value => value === 0))).toBe(true);
});

it('keeps both indices extended through diagonal, upright, and downward positions', () => {
  const frames = motion.frames as MotionFrame[];
  const start = frames[0].bodyHands;
  const upright = frames[12].bodyHands;
  const end = frames[27].bodyHands;
  const indexAxis = (points: MotionFrame['bodyHands']) => delta(points[62], points[59]);
  expect(indexAxis(start)[0]).toBeLessThan(-0.035);
  expect(indexAxis(start)[1]).toBeLessThan(-0.08);
  expect(Math.abs(indexAxis(upright)[0])).toBeLessThan(0.015);
  expect(indexAxis(upright)[1]).toBeLessThan(-0.095);
  expect(indexAxis(end)[1]).toBeGreaterThan(0.075);
  expect(end[54][1] - upright[54][1]).toBeGreaterThan(0.1);
  expect(end[54][0]).toBeGreaterThan(start[54][0]);
  expect(frames.at(-1)?.bodyHands).toEqual(end);
  for (const pose of [start, upright]) {
    const across = delta(pose[59], pose[71]);
    const forward = delta(pose[63], pose[54]);
    expect(across[0] * forward[1] - across[1] * forward[0]).toBeLessThan(-0.004);
  }
  for (let frame = 13; frame <= 27; frame += 1) {
    expect(frames[frame].bodyHands[54][1])
      .toBeGreaterThanOrEqual(frames[frame - 1].bodyHands[54][1]);
  }
  for (const {bodyHands: points} of frames) {
    const direction = indexAxis(points);
    const length = Math.hypot(...direction);
    expect(length).toBeGreaterThan(0.1);
    expect(points[54]).toEqual(points[16]);
    expect(points[33]).toEqual(points[15]);
    for (const tip of [66, 70, 74]) {
      expect(dot(delta(points[tip], points[tip - 3]), direction) / length).toBeLessThan(-0.02);
    }
    for (let point = 0; point < 21; point += 1) {
      const right = points[54 + point];
      const left = points[33 + point];
      expect(left[0] + right[0]).toBeCloseTo(1, 4);
      expect(left.slice(1)).toEqual(right.slice(1));
    }
  }
});
