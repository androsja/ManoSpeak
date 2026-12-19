'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames, handPose} = require('./generate-como-estas-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/conversation');

function buildMotion(recipe) {
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 479 (PDF page 531); awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'como.authoring.json',
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      ownerVisualReference: recipe.ownerVisualReference,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: 250, toMs: recipe.durationMs - 200}],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigLeftForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: 0.9,
      rigRightPalmScaleMax: 0.9,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.handKeyframes.map(({
        frame,
        transitionFrames,
        browRaise,
        smile,
        mouthPucker,
        mouthOpening,
        eyeWidening,
        bend,
        thumbBend,
        forearmAxialRollDegrees,
      }) => ({
        frame,
        transitionFrames,
        browRaise,
        smile,
        mouthPucker,
        mouthOpening,
        eyeWidening,
        left: handPose(bend, thumbBend, forearmAxialRollDegrees),
        right: handPose(bend, thumbBend, forearmAxialRollDegrees),
      })),
    },
    frames: buildFrames(recipe),
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'como.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'como.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`¿CÓMO?: ${motion.frames.length} authored v2 frames; draft only.`);
}

module.exports = {buildMotion};
