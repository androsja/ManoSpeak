import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {riggedFacialEditAtFrame} from '../../src/services/AvatarMotionPresentation';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
const recipe = read('no.authoring.json');
const motion = read('no.motion.json');
const {buildMotion} = require('../generate-no-motion-draft.cjs');

const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));

it('rebuilds the 49-frame NO draft with INSOR p.452 metadata and zero face landmarks', () => {
  expect(buildMotion(recipe)).toEqual(motion);
  const {frames} = parseJsonMotionDocument(motion);
  expect(frames).toHaveLength(49);
  expect(motion.publicationReview.status).toBe('draft');
  expect(motion.authoring.referencePage).toBe(452);
  expect(motion.authoring.referencePdfPage).toBe(504);
  expect(motion.authoring.secondaryReferencePage).toBe(89);
  expect(motion.authoring.strokes).toHaveLength(3);
  expect(motion.avatarProfile.rigRightPalmScaleMin).toBe(1.18);
  expect(frames.every(frame => frame.face.flat().every(value => value === 0))).toBe(true);
});

it('opens index and middle in a V against the thumb, pinches shut three times, and shakes the head', () => {
  const frames = motion.frames as MotionFrame[];
  const openFrames = [0, 4, 18, 34];
  const closedFrames = [10, 12, 26, 28, 41, 48];

  for (const frameIndex of openFrames) {
    const {bodyHands} = frames[frameIndex];
    expect(distance(bodyHands[62], bodyHands[66])).toBeGreaterThan(0.07);
    expect(distance(bodyHands[58], bodyHands[62])).toBeGreaterThan(0.11);
    expect(distance(bodyHands[58], bodyHands[66])).toBeGreaterThan(0.15);
  }

  for (const frameIndex of closedFrames) {
    const {bodyHands} = frames[frameIndex];
    expect(distance(bodyHands[58], bodyHands[62])).toBeLessThan(0.015);
    expect(distance(bodyHands[58], bodyHands[66])).toBeLessThan(0.015);
    expect(distance(bodyHands[62], bodyHands[66])).toBeLessThan(0.02);
  }

  const yaws = frames.map(frame => frame.headOrientation?.yaw ?? 0);
  expect(Math.max(...yaws)).toBeGreaterThan(0.13);
  expect(Math.min(...yaws)).toBeLessThan(-0.13);
  expect(yaws[0]).toBe(0);
  expect(yaws.at(-1)).toBe(0);

  const edit = riggedFacialEditAtFrame(motion.avatarProfile.rigHandKeyframes, 12);
  expect(edit.mouthPucker).toBeCloseTo(0.4);

  // Constant bone lengths across the whole animation and ring/pinky folded.
  const base = frames[0].bodyHands;
  for (const {bodyHands} of frames) {
    expect(bodyHands[54]).toEqual(bodyHands[16]);
    expect(bodyHands.slice(67)).toEqual(base.slice(67));
    for (const [start, end] of [
      [55, 56], [56, 57], [57, 58],
      [59, 60], [60, 61], [61, 62],
      [63, 64], [64, 65], [65, 66],
    ]) {
      expect(distance(bodyHands[start], bodyHands[end]))
        .toBeCloseTo(distance(base[start], base[end]), 4);
    }
  }
});
