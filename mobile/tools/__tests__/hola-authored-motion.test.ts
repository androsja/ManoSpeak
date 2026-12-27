import fs from 'node:fs';
import path from 'node:path';
import {
  riggedFacialEditAtFrame,
  riggedHandsEditPoseAtFrame,
} from '../../src/services/AvatarMotionPresentation';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const mobileDirectory = path.resolve(__dirname, '../..');
const draftDirectory = path.join(mobileDirectory, 'assets/motions/drafts/courtesy');
const motion = JSON.parse(fs.readFileSync(path.join(draftDirectory, 'hola.motion.json'), 'utf8'));
const recipe = JSON.parse(fs.readFileSync(path.join(draftDirectory, 'hola.authoring.json'), 'utf8'));
const sourceMotion = JSON.parse(
  fs.readFileSync(path.join(draftDirectory, 'hola.reference.motion.json'), 'utf8'),
);
const {buildMotion} = require('../generate-hola-motion-draft.cjs');

describe('Authored HOLA draft (owner-provided local pose reference)', () => {
  it('rebuilds a playable draft beginning at source frame 17 with empty uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(motion.frames).toHaveLength(recipe.endReference.draftFrame + 1);
    const referenceIndex = recipe.source.referenceFrame - recipe.source.storedFramesStart;
    expect(motion.frames[0].bodyHands[14]).toEqual(sourceMotion.frames[referenceIndex].bodyHands[14]);
    expect(motion.frames[0].bodyHands[16]).toEqual(sourceMotion.frames[referenceIndex].bodyHands[16]);
    const sourceEndIndex = referenceIndex + recipe.endReference.draftFrame;
    const lastFrame = motion.frames[motion.frames.length - 1];
    expect(lastFrame.bodyHands[14]).toEqual(sourceMotion.frames[sourceEndIndex].bodyHands[14]);
    expect(lastFrame.bodyHands[16]).toEqual(sourceMotion.frames[sourceEndIndex].bodyHands[16]);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(motion.frames.length);
    expect(motion.frames.every((frame: MotionFrame) =>
      frame.bodyHands.length === 75
      && frame.face.length === 468
      && frame.face.flat().every((value: number) => value === 0)
      && frame.bodyHands.flat().every(Number.isFinite),
    )).toBe(true);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring).toMatchObject({
      referenceFrame: 17,
      referenceTimestampMs: 582,
      referenceDurationMs: 2400,
      endReferenceFrame: 19,
      endReferenceTimestampMs: 663,
      endReferenceDurationMs: 1833,
      trimmedSourceFrames: {start: 17, end: 36},
    });
  });

  it('keeps the referenced right-hand controls, extends the left hand down, and shows a joyful expression', () => {
    const profile = motion.avatarProfile;
    const pose = riggedHandsEditPoseAtFrame(profile.rigHandKeyframes, 0);
    const expressionStart = riggedFacialEditAtFrame(profile.rigHandKeyframes, 0);
    const expressionO = riggedFacialEditAtFrame(profile.rigHandKeyframes, 4);
    const expressionBlink = riggedFacialEditAtFrame(profile.rigHandKeyframes, 8);
    const expressionLa = riggedFacialEditAtFrame(profile.rigHandKeyframes, 10);
    const expressionEnd = riggedFacialEditAtFrame(profile.rigHandKeyframes, 19);

    expect(profile).toMatchObject({
      activeHand: 'right',
      forceTwoHands: true,
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'open-palm',
      rigRightPalmAxialRollDegrees: 0,
      contactStartFrame: 0,
      contactEndFrame: 2,
    });
    expect(pose.right).toMatchObject({
      elbowRotation: 0,
      elbowHorizontalOffset: 0,
      elbowVerticalOffset: 0,
      elbowDepthOffset: 0,
      wristPitch: -17,
      wristYaw: 85,
      wristRoll: 4,
      horizontalOffset: 0,
      verticalOffset: 0,
      depthOffset: 0,
      forearmAxialRollDegrees: 0,
      fist: 0,
      thumbExtension: 1,
      fingers: {thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0},
    });
    expect(pose.left).toMatchObject({fist: 0, wristPitch: 0, wristYaw: 0, wristRoll: 0});
    expect(expressionStart.smile).toBe(0.94);
    expect(expressionStart.eyeWidening).toBe(0.45);
    expect(expressionO.mouthOpening).toBe(0.65);
    expect(expressionO.mouthPucker).toBe(0.45);
    expect(expressionBlink.eyeWidening).toBe(-1);
    expect(expressionLa.eyeWidening).toBe(0.55);
    expect(expressionLa.mouthOpening).toBe(0.82);
    expect(expressionEnd.mouthOpening).toBe(0.03);
    expect(expressionEnd.smile).toBe(0.92);
    expect(riggedHandsEditPoseAtFrame(profile.rigHandKeyframes, 8).right).toEqual(pose.right);
    expect(riggedHandsEditPoseAtFrame(profile.rigHandKeyframes, 19).right).toEqual(pose.right);
    expect(motion.frames.every((frame: MotionFrame) =>
      frame.bodyHands[13].every((value: number, axis: number) => value === motion.frames[0].bodyHands[13][axis])
      && frame.bodyHands[15].every((value: number, axis: number) => value === motion.frames[0].bodyHands[15][axis])
      && [41, 45, 49, 53].every(index => frame.bodyHands[index][1] > frame.bodyHands[15][1])
      && frame.bodyHands.slice(33, 54).every((point: number[], index: number) =>
        point.every((value, axis) => value === motion.frames[0].bodyHands[33 + index][axis])),
    )).toBe(true);
    expect(motion.frames[0].bodyHands[13]).toEqual(recipe.leftHand.elbow);
    expect(motion.frames[0].bodyHands[15]).toEqual(recipe.leftHand.wrist);
  });
});
