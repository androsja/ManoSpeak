'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-mama-motion-draft.cjs');
const {buildYHand} = require('./generate-ahora-motion-draft.cjs');
const {relaxedLeftHandPose} = require('./generate-yo-motion-draft.cjs');

const drafts = path.resolve(__dirname, '../assets/motions/drafts');
const directory = path.join(drafts, 'conversation');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function buildMotion(recipe) {
  const {rightHandRigCalibration: calibration} = readJson(path.join(drafts, recipe.calibrationRecipe));
  const keyframes = recipe.keyframes.map(keyframe => ({
    ...recipe.leftRest,
    ...keyframe,
    rightAcross: recipe.rightAcross,
  }));
  const frames = buildFrames({...recipe, keyframes});
  for (const {bodyHands} of frames) {
    const hand = buildYHand(bodyHands.slice(54), calibration, recipe.handshape);
    bodyHands.splice(54, 21, ...hand);
  }

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 147 (PDF page 199), HOY variant 1. The avatar motion awaits owner visual approval.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'hoy.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      ownerVisualReference: recipe.ownerVisualReference,
      strokes: recipe.strokes,
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigRightForearmAxialRollDegrees: recipe.rightForearmAxialRollDegrees,
      rigRightPalmScaleMin: 0.88,
      rigRightPalmScaleMax: 0.88,
      contactAnchor: 'none',
      rigHandKeyframes: [{frame: 0, transitionFrames: 0, left: relaxedLeftHandPose()}],
    },
    frames,
  };
}

if (require.main === module) {
  const motion = buildMotion(readJson(path.join(directory, 'hoy.authoring.json')));
  fs.writeFileSync(path.join(directory, 'hoy.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`HOY: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
