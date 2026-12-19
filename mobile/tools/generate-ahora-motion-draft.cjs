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
const subtract = (a, b) => a.map((value, axis) => value - b[axis]);
const cross = ([ax, ay, az], [bx, by, bz]) => [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
const unit = vector => {
  const length = Math.hypot(...vector);
  return vector.map(value => value / length);
};

function buildYHand(open, calibration, shape) {
  const folded = authoredHand(open, 'right', {gather: 0, pinch: 0, fingerJointAngles: shape.fingerJointAngles}, [0, 0, 0], calibration);
  const forward = unit(subtract(open[8], open[5]));
  const palm = unit(cross(subtract(open[5], open[17]), forward));
  const across = cross(forward, palm);
  const extended = [
    {root: 1, chain: 0, directions: shape.thumbDirections},
    {root: 17, chain: 4, directions: shape.littleFingerDirections},
  ];
  for (const {root, chain, directions} of extended) {
    calibration.chains[chain].lengths.forEach((length, joint) => {
      const [radial, along, depth] = unit(directions[joint]);
      folded[root + joint + 1] = folded[root + joint].map((value, axis) => round(value + length * (
        radial * across[axis] + along * forward[axis] + depth * palm[axis]
      )));
    });
  }
  return folded;
}

function buildMotion(recipe) {
  const {rightHandRigCalibration: calibration} = readJson(path.join(drafts, recipe.calibrationRecipe));
  const keyframes = recipe.keyframes.map(({rightDirection, ...key}) => ({
    ...key,
    rightDirection,
    rightAcross: recipe.rightAcross,
    leftWrist: mirror(key.rightWrist),
    leftElbow: mirror(key.rightElbow),
    leftDirection: [-rightDirection[0], ...rightDirection.slice(1)],
    leftAcross: recipe.rightAcross,
    tangentMode: 'zero',
  }));
  const frames = buildFrames({...recipe, keyframes});
  for (const {bodyHands} of frames) {
    const hand = buildYHand(bodyHands.slice(54), calibration, recipe.handshape);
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
      scope: 'INSOR printed page 142 (PDF page 194), AHORA. Avatar handshape and timing await owner visual approval.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'ahora.authoring.json',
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
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigLeftForearmFollowUpperArmRoll: true,
      rigRightForearmAxialRollDegrees: recipe.rightForearmAxialRollDegrees,
      rigLeftForearmAxialRollDegrees: -recipe.rightForearmAxialRollDegrees,
      rigRightPalmScaleMin: 0.88,
      rigRightPalmScaleMax: 0.88,
      rigLeftPalmScaleMin: 0.88,
      rigLeftPalmScaleMax: 0.88,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.facialKeyframes.map(keyframe => ({
        ...keyframe,
        left: {fist: 0},
        right: {fist: 0},
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const motion = buildMotion(readJson(path.join(directory, 'ahora.authoring.json')));
  fs.writeFileSync(path.join(directory, 'ahora.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`AHORA: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion, buildYHand};
