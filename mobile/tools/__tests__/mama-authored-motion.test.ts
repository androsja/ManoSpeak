import fs from 'node:fs';
import path from 'node:path';
import {riggedFacialEditAtFrame} from '../../src/services/AvatarMotionPresentation';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'mama.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'mama.motion.json'), 'utf8'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-mama-motion-draft.cjs');

test('MAMA draft rebuilds with repeated upper-chest contacts and no captured face', () => {
  expect(buildMotion(recipe)).toEqual(motion);
  expect(parseJsonMotionDocument(motion).frames).toHaveLength(52);
  expect(motion.publicationReview.status).toBe('draft');
  expect(motion.frames.every((frame: {face: number[][]}) => frame.face.flat().every(value => value === 0))).toBe(true);
  expect(motion.avatarProfile.rigRightThumbExtension).toBe(0.66);
  expect(motion.avatarProfile.rigRightForearmAxialRollDegrees).toBe(20);
  expect(motion.avatarProfile.rigRightPalmAxialRollDegrees).toBe(25);
  expect(motion.frames[0].bodyHands[16][0]).toBeLessThan(0.3);
  expect(motion.frames[0].bodyHands[15][0]).toBeGreaterThan(0.7);
  expect(motion.frames[0].bodyHands[16][1]).toBeGreaterThan(1.1);
  expect(motion.frames.every((frame: {bodyHands: number[][]}) => frame.bodyHands[15][0] === 0.8)).toBe(true);
  expect(motion.avatarProfile.rigHandKeyframes[0].right.wristRoll).toBe(13);
  expect(motion.avatarProfile.rigHandKeyframes[0].right.elbowRotation).toBe(-2);
  const expression = riggedFacialEditAtFrame(motion.avatarProfile.rigHandKeyframes, 27);
  expect(expression.smile).toBeCloseTo(0.18);
  expect(expression.mouthOpening).toBeCloseTo(0.18);
  const body = (frame: number) => motion.frames[frame].bodyHands;
  const wrist = body(15)[16];
  expect(body(15)[62][0]).toBeGreaterThan(0.5);
  expect(wrist[2]).toBeLessThan(-0.48);
  for (const frame of [15, 21, 27, 33, 39]) {
    expect(body(frame)[16]).toEqual(wrist);
    expect(body(frame)[14]).toEqual(body(15)[14]);
  }
  expect(body(15)[62][2]).toBeGreaterThan(body(21)[62][2]);
  expect(body(27)[62][2]).toBeGreaterThan(body(33)[62][2]);
  expect(body(39)[62][2]).toBeGreaterThan(body(33)[62][2]);
});
