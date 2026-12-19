import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {riggedFacialEditAtFrame} from '../../src/services/AvatarMotionPresentation';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
const recipe = read('oyente.authoring.json');
const motion = read('oyente.motion.json');
const {buildMotion} = require('../generate-oyente-motion-draft.cjs');

const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));

it('rebuilds the 73-frame OYENTE draft with INSOR p.469 and SignWriting p.96 metadata and zero face landmarks', () => {
  expect(buildMotion(recipe)).toEqual(motion);
  const {frames} = parseJsonMotionDocument(motion);
  expect(frames).toHaveLength(73);
  expect(motion.publicationReview.status).toBe('draft');
  expect(motion.authoring.referencePage).toBe(469);
  expect(motion.authoring.referencePdfPage).toBe(521);
  expect(motion.authoring.secondaryReferencePage).toBe(96);
  expect(motion.authoring.secondaryReferencePdfPage).toBe(110);
  expect(motion.authoring.strokes).toHaveLength(1);
  expect(frames.every(frame => frame.face.flat().every(value => value === 0))).toBe(true);
});

it('starts at the right ear in shape 1, then waves outward into an F pinch with extended outer fingers', () => {
  const frames = motion.frames as MotionFrame[];
  const start = frames[0].bodyHands;
  const end = frames.at(-1)!.bodyHands;

  // Frame 0: index points inward toward the right ear (1 shape) while middle/ring/pinky stay curled.
  expect(distance(start[58], start[62])).toBeGreaterThan(0.08);
  expect(start[62][0]).toBeGreaterThan(start[54][0] + 0.14);
  expect(distance(start[54], start[66])).toBeLessThan(0.11);
  expect(distance(start[54], start[70])).toBeLessThan(0.11);
  expect(distance(start[54], start[74])).toBeLessThan(0.11);

  // Final frames: thumb and index pads pinch into an F ring while middle/ring/pinky extend straight.
  for (const frameIndex of [24, 31, 48, 64, 72]) {
    const {bodyHands} = frames[frameIndex];
    expect(distance(bodyHands[58], bodyHands[62])).toBeLessThan(0.01);
    expect(distance(bodyHands[54], bodyHands[66])).toBeGreaterThan(0.20);
    expect(distance(bodyHands[54], bodyHands[70])).toBeGreaterThan(0.19);
    expect(distance(bodyHands[54], bodyHands[74])).toBeGreaterThan(0.15);
  }

  // Index tip and wrist sweep outward (decreasing normalized X) across multiple waves.
  expect(end[62][0]).toBeLessThan(start[62][0] - 0.30);
  expect(end[54][0]).toBeLessThan(start[54][0] - 0.15);
  const waveY = frames.slice(6, 72).map(frame => frame.bodyHands[54][1]);
  expect(Math.max(...waveY)).toBeGreaterThan(0.61);
  expect(Math.min(...waveY)).toBeLessThan(0.53);

  const edit = riggedFacialEditAtFrame(motion.avatarProfile.rigHandKeyframes, 12);
  expect(edit.smile).toBeCloseTo(0.04);

  // Calibrated segment lengths stay invariant across all frames.
  for (const {bodyHands} of frames) {
    expect(bodyHands[54]).toEqual(bodyHands[16]);
    for (const [startJoint, endJoint] of [
      [55, 56], [56, 57], [57, 58],
      [59, 60], [60, 61], [61, 62],
      [63, 64], [64, 65], [65, 66],
      [67, 68], [68, 69], [69, 70],
      [71, 72], [72, 73], [73, 74],
    ]) {
      expect(distance(bodyHands[startJoint], bodyHands[endJoint]))
        .toBeCloseTo(distance(start[startJoint], start[endJoint]), 4);
    }
  }
});
