'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-buenos-dias-motion-draft.cjs');

const MOBILE_ROOT = path.resolve(__dirname, '..');
const DRAFT_DIRECTORY = path.join(MOBILE_ROOT, 'assets/motions/drafts/courtesy');
const RECIPE_PATH = path.join(DRAFT_DIRECTORY, 'hola.authoring.json');
const DRAFT_PATH = path.join(DRAFT_DIRECTORY, 'hola.motion.json');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function extendLeftArmDownward(frames, recipe) {
  const left = recipe.leftHand;
  if (!left || !Array.isArray(left.elbow) || !Array.isArray(left.wrist)
    || !Array.isArray(left.direction) || !Array.isArray(left.across)) {
    throw new Error('HOLA left hand must define its elbow, wrist, and downward hand direction.');
  }
  const durationMs = ((frames.length - 1) * 1000) / recipe.fps;
  const pose = {
    ms: 0,
    rightWrist: [0.5, 0.5, 0],
    rightElbow: [0.5, 0.7, 0],
    rightDirection: [0, 1, 0],
    rightAcross: [-1, 0, 0],
    leftWrist: left.wrist,
    leftElbow: left.elbow,
    leftDirection: left.direction,
    leftAcross: left.across,
    headPitch: 0,
  };
  const leftFrames = buildFrames({fps: recipe.fps, durationMs, keyframes: [pose]});
  frames.forEach((frame, index) => {
    const leftBodyHands = leftFrames[index].bodyHands;
    frame.bodyHands[13] = leftBodyHands[13];
    frame.bodyHands[15] = leftBodyHands[15];
    for (let landmark = 33; landmark < 54; landmark += 1) {
      frame.bodyHands[landmark] = leftBodyHands[landmark];
    }
  });
}

function buildMotion(recipe, sourceMotion) {
  const referenceFrame = recipe.source && recipe.source.referenceFrame;
  const storedFramesStart = recipe.source && recipe.source.storedFramesStart;
  if (!sourceMotion && recipe.source && typeof recipe.source.motion === 'string') {
    sourceMotion = readJson(path.resolve(MOBILE_ROOT, recipe.source.motion));
  }
  if (!sourceMotion || !Array.isArray(sourceMotion.frames)) {
    throw new Error('HOLA must use its saved local reference motion.');
  }
  const startFrame = referenceFrame - storedFramesStart;
  if (!Number.isInteger(referenceFrame) || !Number.isInteger(storedFramesStart)
    || startFrame < 0 || startFrame >= sourceMotion.frames.length) {
    throw new Error('HOLA source reference frame must point to a captured motion frame.');
  }
  const endDraftFrame = recipe.endReference && recipe.endReference.draftFrame;
  if (!Number.isInteger(endDraftFrame) || endDraftFrame < 1
    || startFrame + endDraftFrame >= sourceMotion.frames.length) {
    throw new Error('HOLA end reference must point to a later frame in the source motion.');
  }
  if (recipe.fps !== sourceMotion.fps) {
    throw new Error('HOLA draft and source motion must use the same frame rate.');
  }

  const right = {
    elbowRotation: recipe.rightHand.elbowRotation,
    elbowHorizontalOffset: recipe.rightHand.elbowHorizontalOffset,
    elbowVerticalOffset: recipe.rightHand.elbowVerticalOffset,
    elbowDepthOffset: recipe.rightHand.elbowDepthOffset,
    wristPitch: recipe.rightHand.wristPitch,
    wristYaw: recipe.rightHand.wristYaw,
    wristRoll: recipe.rightHand.wristRoll,
    horizontalOffset: recipe.rightHand.horizontalOffset,
    verticalOffset: recipe.rightHand.verticalOffset,
    depthOffset: recipe.rightHand.depthOffset,
    forearmAxialRollDegrees: recipe.rightHand.forearmAxialRollDegrees,
    fist: recipe.rightHand.fist,
    thumbExtension: recipe.rightHand.thumbExtension,
    fingers: recipe.rightHand.fingers,
  };

  const sourceEndFrame = referenceFrame + endDraftFrame;
  const frames = sourceMotion.frames.slice(startFrame, startFrame + endDraftFrame + 1)
    .map(frame => JSON.parse(JSON.stringify(frame)));
  extendLeftArmDownward(frames, recipe);
  const originalProfile = sourceMotion.avatarProfile;
  const left = {
    elbowRotation: 0,
    elbowHorizontalOffset: 0,
    elbowVerticalOffset: 0,
    elbowDepthOffset: 0,
    wristPitch: 0,
    wristYaw: 0,
    wristRoll: 0,
    horizontalOffset: 0,
    verticalOffset: 0,
    depthOffset: 0,
    forearmAxialRollDegrees: 0,
    fist: 0,
    fingers: {thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0},
  };
  const avatarProfile = Object.assign({}, originalProfile, {
    activeHand: 'right',
    forceTwoHands: true,
    rigRightHandShape: 'captured',
    rigLeftHandShape: 'open-palm',
    rigRightPalmAxialRollDegrees: recipe.rightHand.palmAxialRollDegrees,
    contactStartFrame: Math.max(0, originalProfile.contactStartFrame - referenceFrame),
    contactEndFrame: Math.max(0, originalProfile.contactEndFrame - referenceFrame),
    rigHandKeyframes: recipe.expression.keyframes.map(keyframe => ({
      frame: keyframe.frame,
      transitionFrames: keyframe.transitionFrames,
      smile: keyframe.smile,
      eyeWidening: keyframe.eyeWidening,
      mouthOpening: keyframe.mouthOpening,
      mouthPucker: keyframe.mouthPucker,
      left,
      right,
    })),
  });
  return {
    version: 2,
    fps: recipe.fps,
    layout: sourceMotion.layout,
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {
      status: 'draft',
      scope: 'Owner-provided local pose reference; awaiting owner visual review.',
    },
    authoring: {
      source: 'trimmed-owner-referenced-motion',
      recipe: 'hola.authoring.json',
      reference: recipe.reference,
      referenceFrame,
      referenceTimestampMs: recipe.source.referenceTimestampMs,
      referenceDurationMs: recipe.source.referenceDurationMs,
      endReferenceFrame: endDraftFrame,
      endReferenceTimestampMs: recipe.endReference.playbackTimestampMs,
      endReferenceDurationMs: recipe.endReference.playbackDurationMs,
      trimmedSourceFrames: {start: referenceFrame, end: sourceEndFrame},
      speechAliases: ['hola'],
    },
    avatarProfile,
    frames,
  };
}

if (require.main === module) {
  const recipe = readJson(RECIPE_PATH);
  const motion = buildMotion(recipe);
  fs.writeFileSync(DRAFT_PATH, `${JSON.stringify(motion)}\n`);
  console.log(`HOLA: ${motion.frames.length} authored frames; local draft only.`);
}

module.exports = {buildMotion};
