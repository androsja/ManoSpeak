'use strict';

const fs = require('node:fs');
const path = require('node:path');

const mobileRoot = path.resolve(__dirname, '..');
const directory = path.join(mobileRoot, 'assets/motions/drafts/conversation');
const leftHandStart = 33;
const leftWrist = 15;
const leftElbow = 13;

function roundCoordinate(value) {
  return Math.round(value * 1e12) / 1e12;
}

function authorHandPath(frames, arrivalFrame, trajectory) {
  const first = frames[0].bodyHands;
  const last = frames[arrivalFrame].bodyHands;
  return frames.map((frame, index) => {
    const t = Math.min(1, index / arrivalFrame);
    const progress = t * t * (3 - 2 * t);
    // Clear the ear immediately, then taper the offset before reaching the chin.
    const clearance = 8 * t * (1 - t) ** 4;
    const bodyHands = [...frame.bodyHands];
    for (const point of [leftElbow, leftWrist, ...Array.from({length: 21}, (_, i) => leftHandStart + i)]) {
      const offset = point === leftElbow ? trajectory.elbowClearance : trajectory.handClearance;
      bodyHands[point] = first[point].map((value, axis) => {
        const startOffset = point === leftElbow ? 0 : trajectory.earAlignment[axis];
        const start = value + startOffset;
        return roundCoordinate(
          start + (last[point][axis] - start) * progress + offset[axis] * clearance,
        );
      });
    }
    return {...frame, bodyHands, headOrientation: {yaw: 0, pitch: 0, roll: 0}};
  });
}

function handPoseFrom(pose) {
  return {
    elbowRotation: pose.elbow.rotation,
    elbowHorizontalOffset: pose.elbow.horizontalOffset,
    elbowVerticalOffset: pose.elbow.verticalOffset,
    elbowDepthOffset: pose.elbow.depthOffset,
    forearmAxialRollDegrees: pose.forearmAxialRollDegrees,
    wristPitch: pose.wrist.pitch,
    wristYaw: pose.wrist.yaw,
    wristRoll: pose.wrist.roll,
    horizontalOffset: pose.position.horizontalOffset,
    verticalOffset: pose.position.verticalOffset,
    depthOffset: pose.position.depthOffset,
    fist: pose.fist,
    pinch: 0,
    fingerBeak: pose.fingerBeak,
    thumbExtension: pose.thumbExtension,
    fingerSplayDegrees: pose.fingerSplayDegrees,
    fingerFanAll: false,
    fingers: pose.fingers,
    fingerJoints: pose.fingerJoints,
  };
}

function buildMotion(recipe) {
  const source = JSON.parse(fs.readFileSync(
    path.join(directory, 'sordo.capture.json'), 'utf8',
  ));
  const trimBeforeFrame = recipe.trimBeforeFrame;
  if (!Number.isInteger(trimBeforeFrame) || trimBeforeFrame < 0 || trimBeforeFrame >= source.frames.length) {
    throw new Error('trimBeforeFrame must identify a source frame in the SORDO motion.');
  }
  const frames = source.frames.slice(trimBeforeFrame);
  const remapFrame = sourceFrame => Math.max(0, sourceFrame - trimBeforeFrame);
  const startPose = recipe.startPose;
  const finalPose = recipe.finalPose;
  const contacts = recipe.contacts;
  if (startPose.sourceFrame !== trimBeforeFrame) {
    throw new Error('startPose.sourceFrame must match trimBeforeFrame.');
  }
  if (finalPose.frame !== remapFrame(finalPose.sourceFrame)) {
    throw new Error('finalPose.frame must be the trimmed index of finalPose.sourceFrame.');
  }
  const contactStartFrame = finalPose.frame;
  const contactEndFrame = frames.length - 1;
  const avatarProfile = {
    ...source.avatarProfile,
    contactStartFrame,
    contactEndFrame,
    rigLeftHandShape: 'index-only',
    rigLeftForearmAxialRollDegrees: finalPose.forearmAxialRollDegrees,
    rigLeftPalmAxialRollDegrees: finalPose.palmAxialRollDegrees,
    rigContactLandmark: contacts.landmark,
    rigContactSnap: contacts.snap,
    rigContactUseAvatarAnchor: contacts.useAvatarAnchor,
    rigContactFadeFrames: contacts.fadeFrames,
    rigLeftFingerSpatialOffsets: {
      ...(source.avatarProfile.rigLeftFingerSpatialOffsets ?? {}),
      [finalPose.fingerSpatialOffset.finger]: {
        lateral: finalPose.fingerSpatialOffset.lateral,
        forward: finalPose.fingerSpatialOffset.forward,
      },
    },
    rigHandKeyframes: [
      {
        frame: 0,
        transitionFrames: startPose.transitionFrames,
        left: handPoseFrom(startPose),
      },
      {
        frame: finalPose.frame,
        transitionFrames: finalPose.transitionFrames,
        left: handPoseFrom(finalPose),
      },
    ],
  };

  return {
    version: 2,
    fps: source.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: `Source frames before ${trimBeforeFrame} are removed; source frame ${trimBeforeFrame} starts the sign, and the owner-supplied final hand controls are applied at trimmed frame ${finalPose.frame}; visual approval pending.`,
    },
    authoring: {
      source: 'procedural-path-between-captured-poses',
      recipe: 'sordo.authoring.json',
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      sourceMotion: recipe.sourceMotion,
      sourceStartFrame: trimBeforeFrame,
      startPoseFrame: 0,
      speechAliases: recipe.releaseMetadata.speechAliases,
      finalPoseFrame: finalPose.frame,
      sourceFinalPoseFrame: finalPose.sourceFrame,
      strokes: [{fromMs: 0, toMs: Math.round(((frames.length - 1) * 1000) / source.fps)}],
    },
    avatarProfile,
    frames: authorHandPath(frames, finalPose.frame, recipe.trajectory),
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'sordo.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'sordo.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`SORDO: source frames before ${recipe.trimBeforeFrame} removed; ${motion.frames.length} v2 frames; source frame ${recipe.trimBeforeFrame} starts the motion with no ear pinning, chin contact at trimmed frame ${motion.avatarProfile.contactStartFrame}, endpoint at trimmed frame ${recipe.finalPose.frame}; draft only.`);
}

module.exports = {buildMotion};
