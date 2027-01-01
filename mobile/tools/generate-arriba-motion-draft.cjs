'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames, handPose, relaxedLeftHandPose} = require('./generate-yo-motion-draft.cjs');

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
      scope: 'INSOR page 127 (PDF page 179) / awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'arriba.authoring.json',
      referencePage: recipe.referencePage,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [
        {fromMs: 133, toMs: 333},
        {fromMs: 500, toMs: 667},
        {fromMs: 833, toMs: 1000},
      ],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: 0.88,
      rigRightPalmScaleMax: 0.88,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.handKeyframes.map(key => ({
        frame: key.frame,
        transitionFrames: key.transitionFrames,
        smile: key.smile,
        mouthPucker: key.mouthPucker,
        mouthOpening: key.mouthOpening,
        eyeWidening: key.eyeWidening,
        browRaise: key.browRaise,
        eyeYaw: key.eyeYaw,
        eyePitch: key.eyePitch,
        left: relaxedLeftHandPose(),
        right: handPose(key.indexBend, key.fistBend, key.thumbBend),
      })),
    },
    frames: buildFrames(recipe),
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'arriba.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'arriba.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`ARRIBA: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
