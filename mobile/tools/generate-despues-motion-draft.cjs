'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-mama-motion-draft.cjs');
const {authoredHand} = require('./generate-aprender-motion-draft.cjs');
const {relaxedLeftHandPose} = require('./generate-yo-motion-draft.cjs');

const drafts = path.resolve(__dirname, '../assets/motions/drafts');
const directory = path.join(drafts, 'conversation');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function buildMotion(recipe) {
  const {rightHandRigCalibration: calibration} = readJson(path.join(drafts, recipe.calibrationRecipe));
  const keyframes = recipe.keyframes.map(keyframe => ({...recipe.leftRest, ...keyframe}));
  const frames = buildFrames({...recipe, keyframes});
  const shape = {gather: 0, pinch: 1, fingerJointAngles: recipe.openFingerJointAngles};
  for (const {bodyHands} of frames) {
    const right = authoredHand(bodyHands.slice(54), 'right', shape, recipe.openThumbTarget, calibration);
    bodyHands.splice(54, 21, ...right);
  }

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 145 (PDF page 197), DESPUÉS, and six owner-provided reference stills. The poses and timing await owner visual approval.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'despues.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      ownerVisualReference: recipe.ownerVisualReference,
      referencePoseFrames: recipe.referencePoseFrames,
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
      rigForearmRollBeforeHand: true,
      rigRightPalmScaleMin: 0.88,
      rigRightPalmScaleMax: 0.88,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.handKeyframes.map(({frame, transitionFrames, forearmAxialRollDegrees}) => ({
        frame,
        transitionFrames,
        right: {fist: 0, forearmAxialRollDegrees, fingerSplayDegrees: 8, fingerFanAll: true},
        left: relaxedLeftHandPose(),
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const motion = buildMotion(readJson(path.join(directory, 'despues.authoring.json')));
  fs.writeFileSync(path.join(directory, 'despues.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`DESPUÉS: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
