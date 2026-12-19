'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-mama-motion-draft.cjs');
const {authoredHand} = require('./generate-aprender-motion-draft.cjs');

const drafts = path.resolve(__dirname, '../assets/motions/drafts');
const directory = path.join(drafts, 'conversation');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function buildMotion(recipe) {
  const {rightHandRigCalibration: calibration} = readJson(path.join(drafts, recipe.calibrationRecipe));
  const frames = buildFrames(recipe);
  const shape = {gather: 0, pinch: 1, fingerJointAngles: recipe.fingerJointAngles};
  for (const {bodyHands} of frames) {
    const left = authoredHand(bodyHands.slice(33, 54), 'left', shape, recipe.leftThumbTarget, calibration);
    const right = authoredHand(bodyHands.slice(54), 'right', shape, recipe.rightThumbTarget, calibration);
    bodyHands.splice(33, 42, ...left, ...right);
  }

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 142 (PDF page 194), ANTES, and five owner-provided stills. The avatar poses and timing await owner visual approval.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'antes.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      ownerVisualReference: recipe.ownerVisualReference,
      referencePoseFrames: recipe.referencePoseFrames,
      strokes: recipe.strokes,
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightFingerStates: {thumb: 'extended'},
      rigLeftFingerStates: {thumb: 'extended'},
      rigRightForearmFollowUpperArmRoll: true,
      rigLeftForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: 0.88,
      rigRightPalmScaleMax: 0.88,
      rigLeftPalmScaleMin: 0.88,
      rigLeftPalmScaleMax: 0.88,
      contactAnchor: 'none',
    },
    frames,
  };
}

if (require.main === module) {
  const motion = buildMotion(readJson(path.join(directory, 'antes.authoring.json')));
  fs.writeFileSync(path.join(directory, 'antes.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`ANTES: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
