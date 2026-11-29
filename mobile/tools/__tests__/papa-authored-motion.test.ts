import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'papa.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'papa.motion.json'), 'utf8'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-papa-motion-draft.cjs');

test('PAPA keeps the arm still while the index repeatedly flexes beside the cheek', () => {
  expect(buildMotion(recipe)).toEqual(motion);
  expect(parseJsonMotionDocument(motion).frames).toHaveLength(61);
  expect(motion.publicationReview.status).toBe('draft');
  expect(motion.avatarProfile.contactAnchor).toBe('cheek');
  expect(motion.avatarProfile.rigContactLandmark).toBe(8);
  expect(motion.avatarProfile.rigContactUseAvatarAnchor).toBe(true);
  expect(motion.frames.every((f: {face: number[][]}) => f.face.flat().every(value => value === 0))).toBe(true);
  const initial = motion.frames[0].bodyHands;
  expect(initial[16][1]).toBeCloseTo(0.43);
  expect(motion.frames.every((f: {bodyHands: number[][]}) =>
    JSON.stringify(f.bodyHands[16]) === JSON.stringify(initial[16])
    && JSON.stringify(f.bodyHands[14]) === JSON.stringify(initial[14]))).toBe(true);
  const pose = (frame: number) => riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, frame).right;
  expect(pose(12).fingerJoints.index[1]).toBeGreaterThan(pose(0).fingerJoints.index[1]);
  expect(pose(24).fingerJoints.index[1]).toBeLessThan(pose(12).fingerJoints.index[1]);
  expect(pose(36).fingerJoints.index[1]).toBeGreaterThan(pose(24).fingerJoints.index[1]);
  expect(pose(36).fingerJoints.middle[1]).toBe(1);
});
