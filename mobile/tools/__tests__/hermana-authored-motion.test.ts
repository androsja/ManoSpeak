import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const motions = path.resolve(__dirname, '../../assets/motions');
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(motions, file), 'utf8'));
const recipe = read('drafts/family/hermana.authoring.json');
const motion = read('drafts/family/hermana.motion.json');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-hermana-motion-draft.cjs');

it('rebuilds the HERMANA draft with the complete HERMANO movement and zero face landmarks', () => {
  const base = read(recipe.baseMotion);
  expect(buildMotion(recipe)).toEqual(motion);
  const {frames} = parseJsonMotionDocument(motion);
  expect(frames).toHaveLength(base.frames.length + recipe.ending.transitionFrames + recipe.ending.holdFrames);
  expect(motion.publicationReview.status).toBe('draft');
  expect(motion.frames.slice(0, base.frames.length)).toEqual(base.frames);
  expect(motion.authoring.speechAliases).toEqual(['hermana', 'hermanas']);
  expect(frames.every(frame => frame.face.flat().every(value => value === 0))).toBe(true);
});

it('raises the right wrist and holds a palm-forward A with the left hand lowered', () => {
  const frames = motion.frames as MotionFrame[];
  const base = read(recipe.baseMotion);
  const start = frames[base.frames.length - 1].bodyHands;
  const arrival = base.frames.length - 1 + recipe.ending.transitionFrames;
  const final = frames[frames.length - 1].bodyHands;
  for (const frame of frames.slice(arrival)) expect(frame.bodyHands).toEqual(final);
  expect(final[16]).toEqual(recipe.ending.rightWrist);
  expect(final[16]).toEqual(final[54]);
  expect(final[15]).toEqual(final[33]);
  expect(final[16][1]).toBeLessThan(start[16][1]);
  expect(final[15][1]).toBeGreaterThan(start[15][1]);
  expect(final[58][0]).toBeGreaterThan(final[59][0] + 0.025);
  expect(final[58][1]).toBeLessThan(final[59][1] - 0.012);
  for (const tip of [62, 66, 70, 74]) {
    expect(final[tip][1]).toBeGreaterThan(final[tip - 3][1] + 0.02);
    expect(final[tip][2]).toBeLessThan(final[tip - 3][2]);
  }
});
