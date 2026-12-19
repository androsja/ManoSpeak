import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
const recipe = read('despues.authoring.json');
const motion = read('despues.motion.json');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-despues-motion-draft.cjs');

function palmNormal(frame: MotionFrame) {
  const points = frame.bodyHands;
  const across = points[59].map((value, axis) => value - points[71][axis]);
  const forward = points[63].map((value, axis) => value - points[54][axis]);
  const normal = [
    across[1] * forward[2] - across[2] * forward[1],
    across[2] * forward[0] - across[0] * forward[2],
    across[0] * forward[1] - across[1] * forward[0],
  ];
  const length = Math.hypot(...normal);
  return normal.map(value => value / length);
}

it('rebuilds a runtime-compatible draft from the cited INSOR entry', () => {
  expect(buildMotion(recipe)).toEqual(motion);
  const {frames} = parseJsonMotionDocument(motion);
  expect(frames).toHaveLength(46);
  expect(motion.publicationReview.status).toBe('draft');
  expect(motion.authoring.referencePage).toBe(145);
  expect(motion.authoring.referencePdfPage).toBe(197);
  expect(motion.avatarProfile.activeHand).toBe('right');
  expect(motion.avatarProfile.forceTwoHands).toBe(false);
  expect(frames.every(frame => frame.face.flat().every(value => value === 0))).toBe(true);
});

it('uses six ordered poses to lift the hand, turn the fingers upward, and lower into the palm-up finish', () => {
  const frames = motion.frames as MotionFrame[];
  const referenceFrames = [0, 11, 16, 21, 26, 33];
  expect(motion.authoring.referencePoseFrames.map(({frame}: {frame: number}) => frame)).toEqual(referenceFrames);
  const start = frames[0].bodyHands;
  const end = frames[33].bodyHands;
  const height = (frame: number) => frames[frame].bodyHands[54][1];
  expect(frames[6].bodyHands).toEqual(start);
  expect(frames.at(-1)?.bodyHands).toEqual(end);
  expect(end[54][2]).toBeLessThan(start[54][2] - 0.2);
  expect(height(11)).toBeLessThan(height(0) - 0.1);
  expect(height(16)).toBeLessThan(height(11) - 0.12);
  expect(height(21)).toBeLessThan(height(16));
  expect(height(26)).toBeCloseTo(height(21), 1);
  expect(height(33)).toBeGreaterThan(height(26) + 0.08);
  expect(start[71][2]).toBeLessThan(start[59][2] - 0.04);
  expect(palmNormal(frames[0])[1]).toBeGreaterThan(0.9);
  expect(palmNormal(frames[11])[1]).toBeGreaterThan(0.65);
  for (const frame of [16, 21, 26]) {
    expect(palmNormal(frames[frame])[2]).toBeGreaterThan(0.9);
  }
  expect(frames[16].bodyHands[66][1]).toBeGreaterThan(height(16));
  expect(frames[21].bodyHands[66][1]).toBeLessThan(height(21) - 0.12);
  expect(frames[26].bodyHands[66][1]).toBeLessThan(height(26) - 0.15);
  expect(palmNormal(frames[33])[1]).toBeLessThan(-0.85);
  for (let frame = 7; frame <= 33; frame += 1) {
    expect(frames[frame].bodyHands[54][2]).toBeLessThanOrEqual(frames[frame - 1].bodyHands[54][2]);
  }
  for (const [index, {bodyHands: points}] of frames.entries()) {
    expect(points[54]).toEqual(points[16]);
    expect(points.slice(33, 54)).toEqual(start.slice(33, 54));
    const pose = riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, index).right;
    expect(pose.fist).toBe(0);
    expect(pose.fingerFanAll).toBe(true);
    for (const tip of [62, 66, 70, 74]) {
      const root = points[tip - 3];
      expect(Math.hypot(...points[tip].map((value, axis) => value - root[axis])))
        .toBeGreaterThan(0.065);
    }
  }
});
