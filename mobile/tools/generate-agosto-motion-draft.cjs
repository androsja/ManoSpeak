'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames: buildBodyFrames} = require('./generate-mama-motion-draft.cjs');
const {buildHandLandmarks} = require('./generate-enero-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function buildMotion(recipe) {
  const frames = buildBodyFrames(recipe);
  const handOffsets = buildHandLandmarks(recipe.handPose);
  for (const frame of frames) {
    const wrist = frame.bodyHands[16];
    handOffsets.forEach((offset, index) => {
      frame.bodyHands[54 + index] = wrist.map((value, axis) =>
        Math.round((value + offset[axis]) * 100000) / 100000);
    });
  }
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 137 (PDF page 189), AGOSTO; awaiting owner visual review and Deaf-led regional review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'agosto.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referenceSection: recipe.referenceSection,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: 200, toMs: 1400}],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightForearmFollowUpperArmRoll: true,
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightPalmScaleMin: 1,
      rigRightPalmScaleMax: 1,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.facialKeyframes.map(({frame, transitionFrames, mouthPucker, mouthOpening}) => ({
        frame,
        transitionFrames,
        mouthPucker,
        mouthOpening,
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = readJson(path.join(directory, 'agosto.authoring.json'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'agosto.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`AGOSTO: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
