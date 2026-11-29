'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames, handPose, relaxedLeftHandPose} = require('./generate-yo-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');

function buildMotion(recipe) {
  const frames = buildFrames(recipe);
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR page 213 (PDF page 265) / awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'papa.authoring.json',
      referencePage: 213,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: 0, toMs: 2000}],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigRightThumbExtension: recipe.handReference.rightThumbExtension,
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: 0.88,
      rigRightPalmScaleMax: 0.88,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'cheek',
      contactStartFrame: 0,
      contactEndFrame: 60,
      rigContactLandmark: 8,
      rigContactUseAvatarAnchor: true,
      rigContactSnap: 0,
      rigContactFadeFrames: 0,
      rigHandKeyframes: recipe.handKeyframes.map(({
        frame,
        transitionFrames,
        smile,
        mouthPucker,
        mouthOpening,
        eyeWidening,
        indexBend,
        fistBend,
        thumbBend,
        forearmAxialRollDegrees,
      }) => ({
        frame,
        transitionFrames,
        smile,
        ...(mouthPucker !== undefined ? {mouthPucker} : {}),
        ...(mouthOpening !== undefined ? {mouthOpening} : {}),
        ...(eyeWidening !== undefined ? {eyeWidening} : {}),
        left: relaxedLeftHandPose(),
        right: {...handPose(indexBend, fistBend, thumbBend, forearmAxialRollDegrees), verticalOffset: recipe.handReference.verticalOffset},
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'papa.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'papa.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`PAPA: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion, buildFrames};
