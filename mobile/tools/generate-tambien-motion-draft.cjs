'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-mama-motion-draft.cjs');
const {authoredHand} = require('./generate-aprender-motion-draft.cjs');

const drafts = path.resolve(__dirname, '../assets/motions/drafts');
const directory = path.join(drafts, 'conversation');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const round = value => Math.round(value * 100000) / 100000;
const mirror = ([x, y, z]) => [round(1 - x), y, z];

function buildMotion(recipe) {
  const {rightHandRigCalibration: calibration} = readJson(path.join(drafts, recipe.calibrationRecipe));
  const keyframes = recipe.keyframes.map(key => ({
    ...key,
    leftWrist: mirror(key.rightWrist),
    leftElbow: mirror(key.rightElbow),
    leftDirection: [-key.rightDirection[0], ...key.rightDirection.slice(1)],
    leftAcross: key.rightAcross,
  }));
  const frames = buildFrames({...recipe, keyframes});
  const shape = {gather: 0, pinch: 1, fingerJointAngles: recipe.handshape.fingerJointAngles};
  for (const {bodyHands} of frames) {
    const open = bodyHands.slice(54);
    const hand = authoredHand(open, 'right', shape, recipe.handshape.thumbTarget, calibration);
    const shaft = open[8].map((value, axis) => value - open[5][axis]);
    const shaftLength = Math.hypot(...shaft);
    let reach = 0;
    calibration.chains[1].lengths.forEach((length, joint) => {
      reach += length;
      hand[6 + joint] = hand[5].map((value, axis) => round(value + shaft[axis] * reach / shaftLength));
    });
    bodyHands.splice(33, 42, ...hand.map(mirror), ...hand);
  }

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 460 (PDF page 512), TAMBIÉN, and three owner-provided stills. Avatar timing and poses await owner visual approval.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'tambien.authoring.json',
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
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigLeftForearmFollowUpperArmRoll: true,
      rigForearmRollBeforeHand: true,
      rigRightPalmScaleMin: 0.88,
      rigRightPalmScaleMax: 0.88,
      rigLeftPalmScaleMin: 0.88,
      rigLeftPalmScaleMax: 0.88,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.forearmKeyframes.map(({frame, transitionFrames, rightRollDegrees}) => ({
        frame,
        transitionFrames,
        left: {fist: 0, forearmAxialRollDegrees: -rightRollDegrees},
        right: {fist: 0, forearmAxialRollDegrees: rightRollDegrees},
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const motion = buildMotion(readJson(path.join(directory, 'tambien.authoring.json')));
  fs.writeFileSync(path.join(directory, 'tambien.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`TAMBIÉN: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
