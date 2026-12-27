import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/food');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'pan.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'pan.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-pan-motion-draft.cjs');

describe('Authored PAN draft (INSOR printed page 70, PDF page 122)', () => {
  it('rebuilds deterministic two-hand frames with uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(49);
    expect(motion.frames.every((frame: MotionFrame) => frame.face.flat().every(value => value === 0)
      && frame.bodyHands.length === 75 && frame.bodyHands.flat().every(Number.isFinite))).toBe(true);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(70);
    expect(motion.authoring.referencePdfPage).toBe(122);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('keeps the support beak still and rotates the thumb without shortening it through two closures', () => {
    const firstBody: MotionFrame['bodyHands'] = motion.frames[0].bodyHands;
    for (const frame of motion.frames as MotionFrame[]) {
      expect(frame.bodyHands.slice(33, 54)).toEqual(firstBody.slice(33, 54));
    }

    const handKeys = motion.avatarProfile.rigHandKeyframes;
    const states = [0, 5, 13, 21, 30].map(frame => riggedHandsEditPoseAtFrame(handKeys, frame));
    expect(states.every(state => state.left.fist === 0 && state.right.fist === 0)).toBe(true);
    expect(states.map(state => state.right.thumbExtension)).toEqual([1, 1, 1, 1, 1]);
    expect(states.map(state => state.right.fingers.thumb)).toEqual([0, 0, 0, 0, 0]);
    expect(states.every(state => state.left.fingerBeak === 0.9)).toBe(true);
    expect(handKeys.every((keyframe: {smile: number}) => keyframe.smile === 0.3)).toBe(true);
    for (const finger of ['index', 'middle', 'ring', 'pinky'] as const) {
      expect(states.map(state => state.right.fingerJoints[finger])).toEqual([
        [0, 0, 0], [0, 0.25, 0.25], [0, 0, 0], [0, 0.25, 0.25], [0, 0, 0],
      ]);
    }
    const thumbOffset = (body: MotionFrame['bodyHands']) =>
      body[58].map((value, axis) => value - body[16][axis]);
    const thumbLength = (body: MotionFrame['bodyHands']) => Math.hypot(...thumbOffset(body));
    const closedBody: MotionFrame['bodyHands'] = motion.frames[5].bodyHands;
    expect(thumbOffset(firstBody)[1]).toBeGreaterThan(thumbOffset(closedBody)[1] + 0.01);
    expect(thumbLength(closedBody)).toBeCloseTo(thumbLength(firstBody), 2);
    expect(thumbLength(motion.frames[21].bodyHands)).toBeCloseTo(thumbLength(firstBody), 2);
    expect(Math.hypot(...firstBody[37].map((value, axis) => value - firstBody[41][axis])))
      .toBeLessThan(0.09);
    expect(firstBody[16][0]).toBeLessThan(motion.frames[5].bodyHands[16][0] - 0.08);
    expect(motion.frames[48].bodyHands[16][0]).toBeGreaterThan(motion.frames[24].bodyHands[16][0]);
    expect(motion.frames[48].bodyHands[16][2]).toBeCloseTo(motion.frames[24].bodyHands[16][2]);

    const contactBody: MotionFrame['bodyHands'] = motion.frames[5].bodyHands;
    const leftHand = contactBody.slice(33, 54);
    const rightHand = contactBody.slice(54, 75);
    const closestContact = Math.min(...leftHand.flatMap(left => rightHand.map(right => (
      Math.hypot(...left.map((value, axis) => value - right[axis]))
    ))));
    expect(closestContact).toBeLessThan(0.08);
    expect(closestContact).toBeGreaterThan(0.005);
    expect(motion.avatarProfile.forceTwoHands).toBe(true);
    expect(motion.avatarProfile.contactAnchor).toBe('none');
    expect(motion.avatarProfile.activeHand).toBe('right');
  });
});
