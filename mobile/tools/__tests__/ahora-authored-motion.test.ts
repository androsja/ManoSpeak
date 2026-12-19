import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {riggedFacialEditAtFrame} from '../../src/services/AvatarMotionPresentation';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const drafts = path.resolve(__dirname, '../../assets/motions/drafts');
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(drafts, file), 'utf8'));
const recipe = read('conversation/ahora.authoring.json');
const motion = read('conversation/ahora.motion.json');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-ahora-motion-draft.cjs');

it('rebuilds a runtime-compatible draft with the INSOR reference and uncaptured face', () => {
  expect(buildMotion(recipe)).toEqual(motion);
  const parsed = parseJsonMotionDocument(motion);
  expect(parsed.frames).toHaveLength(46);
  expect(motion.publicationReview.status).toBe('draft');
  expect(motion.authoring.referencePage).toBe(142);
  expect(motion.authoring.referencePdfPage).toBe(194);
  expect(motion.avatarProfile.forceTwoHands).toBe(true);
  expect(parsed.frames.every(frame => frame.face.flat().every(value => value === 0))).toBe(true);
});

it('uses a gentle closed-mouth smile during the motion with no head gesture', () => {
  const keys = motion.avatarProfile.rigHandKeyframes;
  const smileAt = (frame: number) => riggedFacialEditAtFrame(keys, frame).smile;
  expect(smileAt(0)).toBeCloseTo(0.1);
  expect(smileAt(12)).toBeGreaterThan(smileAt(0));
  expect(smileAt(15)).toBeCloseTo(0.24);
  expect(smileAt(33)).toBeCloseTo(0.24);
  expect(smileAt(45)).toBeCloseTo(0.1);
  for (const [index, frame] of (motion.frames as MotionFrame[]).entries()) {
    expect(riggedFacialEditAtFrame(keys, index).mouthOpening).toBe(0);
    expect(frame.headOrientation).toEqual({yaw: 0, pitch: 0, roll: 0});
  }
});

it('starts high and lowers, raises, and lowers both wrists with mirrored Y handshapes', () => {
  const frames = motion.frames as MotionFrame[];
  const first = frames[0].bodyHands;
  const last = frames[frames.length - 1].bodyHands;
  const {chains} = read(recipe.calibrationRecipe).rightHandRigCalibration;
  expect(last[54][1] - first[54][1]).toBeGreaterThan(0.25);
  expect(frames[6].bodyHands).toEqual(first);
  const descents = [[6, 15], [24, 33]];
  expect(motion.authoring.strokes).toHaveLength(descents.length);
  for (const [start, end] of descents) {
    expect(frames[start].bodyHands).toEqual(first);
    expect(frames[end].bodyHands).toEqual(last);
    for (let index = start + 1; index <= end; index += 1) {
      expect(frames[index].bodyHands[54][1]).toBeGreaterThanOrEqual(frames[index - 1].bodyHands[54][1]);
    }
  }
  for (let index = 16; index <= 24; index += 1) {
    expect(frames[index].bodyHands[54][1]).toBeLessThanOrEqual(frames[index - 1].bodyHands[54][1]);
  }
  for (const {bodyHands: hand} of frames) {
    expect(hand[54]).toEqual(hand[16]);
    expect(hand[33]).toEqual(hand[15]);
    expect(hand[53][0] - hand[74][0]).toBeGreaterThan(0.05);
    expect(hand[58][0]).toBeLessThan(hand[55][0] - 0.035);
    expect(hand[58][1]).toBeLessThan(hand[55][1] - 0.1);
    expect(hand[74][0]).toBeGreaterThan(hand[71][0] + 0.05);
    expect(hand[74][1]).toBeLessThan(hand[71][1] - 0.02);
    const wrist = hand[54];
    const forearm = wrist.map((value, axis) => value - hand[14][axis]);
    const palm = wrist.map((value, axis) => (
      (hand[59][axis] + hand[63][axis] + hand[67][axis] + hand[71][axis]) / 4 - value
    ));
    const palmLength = Math.hypot(...palm);
    const alignment = forearm.reduce((sum, value, axis) => sum + value * palm[axis], 0)
      / (Math.hypot(...forearm) * palmLength);
    expect(alignment).toBeGreaterThan(Math.cos(Math.PI / 4));
    for (const tip of [62, 66, 70]) {
      const alongPalm = hand[tip].reduce((sum, value, axis) => (
        sum + (value - hand[tip - 3][axis]) * palm[axis]
      ), 0) / palmLength;
      expect(alongPalm).toBeLessThan(-0.025);
    }
    for (let point = 0; point < 21; point += 1) {
      const right = hand[54 + point];
      const left = hand[33 + point];
      expect(left[0] + right[0]).toBeCloseTo(1, 4);
      expect(left.slice(1)).toEqual(right.slice(1));
    }
    for (const [finger, root] of [55, 59, 63, 67, 71].entries()) {
      const lengths = chains[finger].lengths as number[];
      lengths.forEach((length, joint) => {
        const from = hand[root + joint];
        const to = hand[root + joint + 1];
        expect(Math.hypot(...to.map((value, axis) => value - from[axis]))).toBeCloseTo(length, 4);
      });
    }
  }
});
