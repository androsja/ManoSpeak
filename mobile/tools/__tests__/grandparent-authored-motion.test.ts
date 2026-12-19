import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {riggedFacialEditAtFrame, riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const {buildMotion} = require('../generate-grandparent-motion-draft.cjs');
const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const read = (slug: string, suffix: string) => JSON.parse(fs.readFileSync(path.join(directory, `${slug}.${suffix}.json`), 'utf8'));

describe.each(['abuelo', 'abuela'])('%s authored LSC draft', slug => {
  const recipe = read(slug, 'authoring');
  const motion = read(slug, 'motion');

  it('rebuilds a valid draft with the documented reference and uncaptured face', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(1 + (recipe.durationMs * recipe.fps) / 1000);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(205);
    expect(motion.authoring.referencePdfPage).toBe(257);
    expect(motion.authoring.speechAliases).toEqual([slug, `${slug}s`]);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
  });

});

describe('abuela', () => {
  const recipe = read('abuela', 'authoring');
  const motion = read('abuela', 'motion');

  it('keeps a fixed elbow as the wrist and fingertips turn through two 36-degree sweeps', () => {
    expect(motion.avatarProfile.contactAnchor).toBe('cheek');
    expect(motion.avatarProfile.rigContactSnap).toBe(0);
    expect(motion.avatarProfile.contactStartFrame).toBe(0);
    expect(motion.avatarProfile.contactEndFrame).toBe(105);
    expect(motion.authoring.strokes).toEqual([
      {fromMs: 400, toMs: 1700},
      {fromMs: 2100, toMs: 3400},
    ]);
    expect(motion.frames[0].bodyHands).toEqual(motion.frames[12].bodyHands);
    const contactStart = motion.frames[12].bodyHands as MotionFrame['bodyHands'];
    for (const {bodyHands} of motion.frames.slice(0, 106) as MotionFrame[]) {
      for (const index of [14, 62, 66, 70, 74]) {
        expect(bodyHands[index]).toEqual(contactStart[index]);
      }
      expect(bodyHands[16]).toEqual(bodyHands[54]);
      const forearm = bodyHands[54].map((value, axis) => value - bodyHands[14][axis]);
      expect(Math.hypot(...forearm)).toBeCloseTo(recipe.cheekForearmLength, 4);
    }
    const wristAt = (frame: number) => motion.frames[frame].bodyHands[54] as MotionFrame['bodyHands'][number];
    const contactLine = contactStart[70].map((value, axis) => value - contactStart[62][axis]);
    const rotationAxis = contactLine.map(value => value / Math.hypot(...contactLine));
    const palmDirectionAt = (frame: number) => {
      const knuckle = motion.frames[frame].bodyHands[63] as MotionFrame['bodyHands'][number];
      const palm = knuckle.map((value, axis) => value - wristAt(frame)[axis]);
      const along = palm.reduce((sum, value, axis) => sum + value * rotationAxis[axis], 0);
      return palm.map((value, axis) => value - along * rotationAxis[axis]);
    };
    const rollAt = (frame: number) => riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, frame)
      .right.forearmAxialRollDegrees;
    expect(motion.avatarProfile.rigForearmRollBeforeHand).toBe(true);
    for (const [first, last] of [[12, 51], [63, 102]]) {
      const start = palmDirectionAt(first);
      const end = palmDirectionAt(last);
      const cosine = start.reduce((sum, value, axis) => sum + value * end[axis], 0)
        / (Math.hypot(...start) * Math.hypot(...end));
      expect(Math.acos(cosine) * 180 / Math.PI).toBeCloseTo(36, 0);
      expect(wristAt(first)[0] - wristAt(last)[0]).toBeGreaterThan(0.04);
      expect(rollAt(first) - rollAt(last)).toBeCloseTo(20.16);
      for (const tipIndex of [62, 66, 70, 74]) {
        const terminalAt = (frame: number) => {
          const points = motion.frames[frame].bodyHands as MotionFrame['bodyHands'];
          return points[tipIndex].map((value, axis) => value - points[tipIndex - 1][axis]);
        };
        const initial = terminalAt(first);
        const turned = terminalAt(last);
        const terminalCosine = initial.reduce((sum, value, axis) => sum + value * turned[axis], 0)
          / (Math.hypot(...initial) * Math.hypot(...turned));
        expect(Math.acos(terminalCosine) * 180 / Math.PI).toBeGreaterThan(30);
      }
      for (let frame = first + 1; frame <= last; frame += 1) {
        expect(wristAt(frame)[0]).toBeLessThanOrEqual(wristAt(frame - 1)[0]);
        const step = wristAt(frame).map((value, axis) => value - wristAt(frame - 1)[axis]);
        expect(Math.hypot(...step)).toBeLessThan(0.004);
      }
    }
    expect(rollAt(41)).toBeLessThan(rollAt(12));
    expect(rollAt(41)).toBeGreaterThan(rollAt(51));
    expect(wristAt(63)).toEqual(wristAt(12));
    expect(wristAt(102)).toEqual(wristAt(51));
  });

  it('keeps the fingertip pads gathered and aimed toward the cheek during the pivot', () => {
    const {contactStartFrame, contactEndFrame, rigContactLandmark, rigHandKeyframes} = motion.avatarProfile;
    expect(rigContactLandmark).toBe(8);
    for (let frame = contactStartFrame; frame <= contactEndFrame; frame += 1) {
      const points = motion.frames[frame].bodyHands as MotionFrame['bodyHands'];
      const wrist = points[54];
      const tipIndices = [62, 66, 70, 74];
      const [indexTip, middleTip, ringTip] = tipIndices.map(index => points[index]);
      const thumbTip = points[58];
      expect(thumbTip[0]).toBeLessThan(indexTip[0]);
      expect(thumbTip[1]).toBeGreaterThan(indexTip[1]);
      expect(middleTip[0]).toBeGreaterThan(Math.max(indexTip[0], ringTip[0]));
      expect(middleTip[1] - indexTip[1]).toBeGreaterThan(0.005);
      expect(ringTip[1] - middleTip[1]).toBeGreaterThan(0.005);
      for (const [finger, tipIndex] of tipIndices.entries()) {
        const tip = points[tipIndex];
        const distalJoint = points[tipIndex - 1];
        expect(tip[0] - wrist[0]).toBeGreaterThan(0.05);
        expect(tip[2] - distalJoint[2]).toBeGreaterThan(0.01);
        const horizontal = Math.hypot(tip[0] - distalJoint[0], tip[2] - distalJoint[2]);
        expect(Math.abs(tip[1] - distalJoint[1]) / horizontal).toBeLessThan(0.5);
        const firstJoint = points[tipIndex - 2];
        const knuckle = points[tipIndex - 3];
        const proximal = firstJoint.map((value, axis) => value - knuckle[axis]);
        const middle = distalJoint.map((value, axis) => value - firstJoint[axis]);
        const bendCosine = proximal.reduce((sum, value, axis) => sum + value * middle[axis], 0)
          / (Math.hypot(...proximal) * Math.hypot(...middle));
        expect(bendCosine).toBeLessThan(finger === 3 ? 0.972 : 0.88);
        const {lengths} = recipe.rightHandRigCalibration.chains[finger + 1];
        lengths.forEach((length: number, joint: number) => {
          const from = points[tipIndex - 3 + joint];
          const to = points[tipIndex - 2 + joint];
          expect(Math.hypot(...to.map((value, axis) => value - from[axis]))).toBeCloseTo(length, 4);
        });
        expect(Math.hypot(...tip.map((value, axis) => value - indexTip[axis]))).toBeLessThan(0.025);
      }
      const pose = riggedHandsEditPoseAtFrame(rigHandKeyframes, frame).right;
      expect(pose.fingerBeak).toBe(0);
      expect(Object.values(pose.fingerJoints).flat().every(value => value === 0)).toBe(true);
    }
  });

  it('raises the palm in line with the forearm during the cheek pivot', () => {
    const {contactStartFrame, contactEndFrame} = motion.avatarProfile;
    expect(motion.avatarProfile.rigRightForearmAxialRollDegrees).toBe(45);
    for (let frame = contactStartFrame; frame <= contactEndFrame; frame += 1) {
      const points = motion.frames[frame].bodyHands as MotionFrame['bodyHands'];
      const [elbowX, elbowY] = points[14];
      const [wristX, wristY] = points[54];
      const [knuckleX, knuckleY] = points[63];
      const forearm = [wristX - elbowX, wristY - elbowY];
      const palm = [knuckleX - wristX, knuckleY - wristY];
      const alignment = (forearm[0] * palm[0] + forearm[1] * palm[1])
        / (Math.hypot(...forearm) * Math.hypot(...palm));
      expect(alignment).toBeGreaterThan(0.9);
    }
  });

  it('leaves the cheek and holds the final A handshape beside the face', () => {
    expect(motion.frames[124].bodyHands).toEqual(motion.frames[138].bodyHands);
    expect(motion.frames[138].bodyHands[16][1]).toBeGreaterThan(motion.frames[105].bodyHands[16][1]);
    expect(riggedFacialEditAtFrame(motion.avatarProfile.rigHandKeyframes, 0).mouthPucker).toBeGreaterThan(0);
    expect(riggedFacialEditAtFrame(motion.avatarProfile.rigHandKeyframes, 138).mouthPucker).toBe(0);
    const final = motion.frames[138].bodyHands as MotionFrame['bodyHands'];
    const thumb = final[58];
    const indexKnuckle = final[59];
    expect(thumb[0] - indexKnuckle[0]).toBeGreaterThan(0.025);
    expect(indexKnuckle[1] - thumb[1]).toBeGreaterThan(0.012);
    for (const index of [62, 66, 70, 74]) {
      expect(final[index][1] - final[index - 3][1]).toBeGreaterThan(0.02);
    }
  });
});

it('keeps separate speech aliases for the two variants', () => {
  const abuelo = read('abuelo', 'motion');
  const abuela = read('abuela', 'motion');
  expect(abuelo.authoring.speechAliases).not.toEqual(abuela.authoring.speechAliases);
});

it('reuses the approved cheek motion and finishes abuelo with a front-facing O', () => {
  const motion = read('abuelo', 'motion');
  const base = read('abuela', 'motion');
  const keys = motion.avatarProfile.rigHandKeyframes;
  const {contactStartFrame, contactEndFrame} = motion.avatarProfile;
  expect(contactStartFrame).toBe(0);
  expect(contactEndFrame).toBe(base.avatarProfile.contactEndFrame);
  expect(motion.authoring.strokes).toEqual(base.authoring.strokes);
  expect(motion.frames.slice(0, contactEndFrame + 1)).toEqual(base.frames.slice(0, contactEndFrame + 1));
  expect(riggedFacialEditAtFrame(keys, 0).mouthPucker).toBeGreaterThan(0.3);
  const lastFrame = motion.frames.length - 1;
  expect(riggedFacialEditAtFrame(keys, lastFrame).mouthPucker).toBe(0);
  const last = motion.frames[lastFrame].bodyHands as MotionFrame['bodyHands'];
  expect(last).toEqual(motion.frames[124].bodyHands);
  expect(last[16][1]).toBeGreaterThan(motion.frames[contactEndFrame].bodyHands[16][1]);
  expect(last[16][2]).toBeLessThan(motion.frames[contactEndFrame].bodyHands[16][2]);
  // Thumb and index pads meet while the index arches visibly above the thumb.
  expect(Math.hypot(...last[58].map((v: number, i: number) => v - last[62][i]))).toBeLessThan(0.01);
  expect(last[56][1] - last[60][1]).toBeGreaterThan(0.04);
  const opening = [55, 56, 57, 58, 61, 60, 59].map(index => last[index]);
  const projectedArea = (axisA: number, axisB: number) => Math.abs(opening.reduce((sum, point, i) => {
    const next = opening[(i + 1) % opening.length];
    return sum + point[axisA] * next[axisB] - point[axisB] * next[axisA];
  }, 0)) / 2;
  const frontalArea = projectedArea(0, 1);
  expect(frontalArea).toBeGreaterThan(0.003);
  expect(frontalArea).toBeGreaterThan(3 * Math.max(projectedArea(0, 2), projectedArea(1, 2)));
  for (const tip of [66, 70, 74]) {
    expect(Math.hypot(last[tip][0] - last[62][0], last[tip][1] - last[62][1])).toBeLessThan(0.025);
    expect(last[tip][1]).toBeGreaterThan(last[tip - 1][1]);
  }
});
