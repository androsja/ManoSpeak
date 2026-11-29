import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';
import {riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'enero.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'enero.motion.json'), 'utf8'));
const {buildMotion} = require('../generate-enero-motion-draft.cjs');

describe('Authored ENERO draft (INSOR page 135 / PDF page 187)', () => {
  it('rebuilds deterministic v2 frames and leaves uncaptured face landmarks at zero', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(37);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('preserves the accepted wrist and forearm rotation with fixed arm targets', () => {
    const frames = motion.frames;
    expect(frames[0].bodyHands[54 + 10][1]).toBeLessThan(frames[0].bodyHands[12][1]);
    expect(frames[0].bodyHands[16][0]).toBeLessThan(frames[0].bodyHands[12][0]);
    expect(frames[0].bodyHands[16][2]).toBeLessThan(-0.1);
    expect(frames[0].bodyHands[54 + 5][1]).toBeLessThan(frames[0].bodyHands[54][1]);
    expect(motion.avatarProfile.rigHandKeyframes[0].right.fist).toBe(0);
    expect(motion.avatarProfile.rigHandKeyframes[0].right.depthOffset).toBe(0);
    expect(motion.avatarProfile.rigHandKeyframes[0].right.thumbExtension).toBe(1);
    expect(motion.avatarProfile.rigHandKeyframes[0].right.fingerJoints).toBeUndefined();
    expect(frames[6].bodyHands[16][2]).toBeLessThan(-0.1);
    expect(frames.every((frame: MotionFrame) => frames[0].bodyHands[16].every(
      (value, axis) => value === frame.bodyHands[16][axis],
    ))).toBe(true);
    expect(motion.avatarProfile.rigHandKeyframes.slice(2, 8).map(
      (keyframe: {right: {wristYaw: number}}) => keyframe.right.wristYaw,
    )).toEqual([25, -25, 25, -25, 25, -25]);
    expect(motion.avatarProfile.rigHandKeyframes.slice(2, 8).map(
      (keyframe: {right: {forearmAxialRollDegrees: number}}) => keyframe.right.forearmAxialRollDegrees,
    )).toEqual([18, -18, 18, -18, 18, -18]);
    expect(frames[0].bodyHands[14]).toEqual(frames[36].bodyHands[14]);
    expect(frames[0].bodyHands.slice(33, 54)[0]).toEqual(recipe.restPose.leftWrist);
    expect(frames[36].bodyHands[16]).toEqual(frames[0].bodyHands[16]);
  });

  it('holds a forward-facing initial E with the hand attached to the forearm before rotating', () => {
    motion.frames.forEach((frame: MotionFrame) => {
      const elbow = frame.bodyHands[14];
      const wrist = frame.bodyHands[16];
      expect(elbow[0]).toBe(wrist[0]);
      expect(elbow[2]).toBe(wrist[2]);
      expect(elbow[1]).toBeGreaterThan(wrist[1]);
    });
    for (let frame = 0; frame <= 6; frame++) {
      const pose = riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, frame).right;
      expect(pose.wristPitch).toBe(0);
      expect(pose.wristYaw).toBe(0);
      expect(pose.wristRoll).toBe(0);
      expect(pose.forearmAxialRollDegrees).toBe(0);
      expect(pose.depthOffset).toBe(0);
    }
    expect(riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, 10).right.wristYaw).toBe(25);
  });

  it('keeps the thumb low on the index side and curls four adjacent fingers toward the palm', () => {
    const hand: MotionFrame['bodyHands'] = motion.frames[0].bodyHands.slice(54, 75);
    const thumbTip = hand[4];
    expect(thumbTip[0]).toBeGreaterThan(hand[9][0] + 0.01);
    expect(thumbTip[1]).toBeGreaterThan(hand[5][1] + 0.02);
    expect(thumbTip[2]).toBeLessThan(hand[1][2] - 0.02);
    const tips = [8, 12, 16, 20].map(index => hand[index]);
    tips.slice(1).forEach((tip, index) => expect(tip[0]).toBeLessThan(tips[index][0]));
    [5, 9, 13, 17].forEach(base => {
      expect(hand[base + 3][1]).toBeGreaterThan(hand[base + 1][1] + 0.02);
      expect(hand[base + 3][2]).toBeLessThan(hand[base][2] - 0.02);
    });
    [1, 5, 9, 13, 17].forEach(base => {
      for (let joint = 0; joint < 3; joint++) {
        const length = Math.hypot(...hand[base + joint].map(
          (value, axis) => value - hand[base + joint + 1][axis],
        ));
        expect(length).toBeGreaterThan(0.015);
        expect(length).toBeLessThan(0.08);
      }
    });
    motion.frames.forEach((frame: MotionFrame) => expect(frame.bodyHands.slice(54, 75)).toEqual(hand));
    expect(motion.avatarProfile.rigRightPalmScaleMin).toBeGreaterThanOrEqual(0.95);
    expect(motion.avatarProfile.rigRightPalmScaleMax).toBeLessThanOrEqual(1.05);
  });

  it('rests the other hand below the hip and preserves the INSOR handshape citation', () => {
    motion.frames.forEach((frame: MotionFrame) => {
      expect(frame.bodyHands[15][1]).toBeGreaterThan(frame.bodyHands[23][1]);
      expect(frame.bodyHands[15][0]).toBeGreaterThan(frame.bodyHands[23][0]);
    });
    expect(motion.authoring.handshapeReference.referencePage).toBe(573);
    expect(motion.authoring.handshapeReference.pdfPage).toBe(625);
  });

  it('promotes exactly the owner-reviewed frames and profile with the enero speech alias', () => {
    const approved = JSON.parse(fs.readFileSync(path.resolve(directory, '../../enero.motion.json'), 'utf8'));
    const catalog = JSON.parse(fs.readFileSync(path.resolve(directory, '../../../data/lsc_linguistic_catalog.json'), 'utf8'));
    const manifest = JSON.parse(fs.readFileSync(path.resolve(directory, '../../published_signs.json'), 'utf8'));
    const entry = catalog.entries.find((candidate: {gloss: string}) => candidate.gloss === 'ENERO');
    expect(approved.publicationReview.status).toBe('approved');
    expect(approved.publicationReview.approvedBy).toBe('project_owner');
    expect(approved.frames).toEqual(motion.frames);
    expect(approved.avatarProfile).toEqual(motion.avatarProfile);
    expect(parseJsonMotionDocument(approved).frames).toHaveLength(37);
    expect(manifest.publishedGlosses).toContain('ENERO');
    expect(entry.review.status).toBe('approved');
    expect(entry.review.ownerApproval.approvedAt).toBe(approved.publicationReview.approvedAt);
    expect(entry.spanish.lemmas).toContain('enero');
  });
});
