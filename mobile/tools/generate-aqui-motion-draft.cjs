'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames, handPose, relaxedLeftHandPose} = require('./generate-yo-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/conversation');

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
      scope: 'INSOR printed page 127 (PDF page 179), AQUÍ. The owner visual review is pending.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'aqui.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      ownerVisualReference: recipe.ownerVisualReference,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: recipe.strokes,
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: 0.9,
      rigRightPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.handKeyframes.map(({
        frame,
        transitionFrames,
        smile,
        mouthPucker,
        mouthOpening,
        eyeWidening,
        thumbExtension,
        indexBend,
        fistBend,
        thumbBend,
      }) => ({
        frame,
        transitionFrames,
        smile,
        mouthPucker,
        mouthOpening,
        eyeWidening,
        left: relaxedLeftHandPose(),
        right: {
          ...handPose(indexBend, fistBend, thumbBend),
          ...(thumbExtension !== undefined ? {thumbExtension} : {}),
        },
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'aqui.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'aqui.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`AQUÍ: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
