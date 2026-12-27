'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames: buildBodyFrames} = require('./generate-mama-motion-draft.cjs');
const {buildHandLandmarks} = require('./generate-enero-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function round(value) {
  return Math.round(value * 100000) / 100000;
}

function smoothstep(amount) {
  const t = Math.max(0, Math.min(1, amount));
  return t * t * (3 - 2 * t);
}

function buildMotion(recipe) {
  const baseFrames = buildBodyFrames(recipe);
  const openLandmarks = buildHandLandmarks(recipe.openHandPose);
  const closedLandmarks = buildHandLandmarks(recipe.handPose);
  const morphDurationMs = recipe.morphDurationMs ?? 350;
  const morphFrames = Math.round((morphDurationMs * recipe.fps) / 1000);
  const totalFrames = Math.round((recipe.durationMs * recipe.fps) / 1000);

  const frames = baseFrames.map((frame, index) => {
    const ms = (index * 1000) / recipe.fps;
    const progress = smoothstep(morphDurationMs <= 0 ? 1 : ms / morphDurationMs);
    const bodyHands = frame.bodyHands.map(point => [...point]);
    const wrist = bodyHands[16];
    for (let landmark = 0; landmark < 21; landmark += 1) {
      const start = openLandmarks[landmark];
      const end = closedLandmarks[landmark];
      bodyHands[54 + landmark] = [0, 1, 2].map(axis => (
        round(wrist[axis] + start[axis] + (end[axis] - start[axis]) * progress)
      ));
    }
    return {...frame, bodyHands};
  });

  const rightHandPose = (wristPitch, wristYaw, wristRoll, forearmAxialRollDegrees) => ({
    fist: 0,
    depthOffset: recipe.motion.handDepthOffset,
    forearmAxialRollDegrees,
    wristPitch,
    wristYaw,
    wristRoll,
  });

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 138 (PDF page 190), OCTUBRE; awaiting owner visual review and Deaf-led regional review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'octubre.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referenceSection: recipe.referenceSection,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: 0, toMs: morphDurationMs}, {fromMs: 480, toMs: 1980}],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      contactAnchor: 'none',
      rigRightPalmScaleMin: recipe.handPose.palmScale,
      rigRightPalmScaleMax: recipe.handPose.palmScale,
      rigHandKeyframes: [
        {
          frame: 0,
          transitionFrames: 0,
          right: rightHandPose(0, 0, 0, 0),
          left: {fist: 0},
        },
        {
          frame: morphFrames,
          transitionFrames: morphFrames,
          right: rightHandPose(
            recipe.motion.wristPitchDegrees ?? 0,
            recipe.motion.wristYawDegrees ?? 0,
            recipe.motion.wristRollDegrees ?? 0,
            recipe.motion.forearmRollDegrees ?? 0,
          ),
          left: {fist: 0},
        },
        {
          frame: totalFrames,
          transitionFrames: 0,
          right: rightHandPose(
            recipe.motion.wristPitchDegrees ?? 0,
            recipe.motion.wristYawDegrees ?? 0,
            recipe.motion.wristRollDegrees ?? 0,
            recipe.motion.forearmRollDegrees ?? 0,
          ),
          left: {fist: 0},
        },
      ],
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = readJson(path.join(directory, 'octubre.authoring.json'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'octubre.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`OCTUBRE: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
