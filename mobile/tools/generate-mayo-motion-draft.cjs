'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-querer-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const recipePath = path.join(directory, 'mayo.authoring.json');
const round = value => Math.round(value * 100000) / 100000;
const mirrorPoint = ([x, y, z]) => [round(1 - x), y, z];

function fingerCurl(bend, scale) {
  const clampUnit = value => Math.min(1, round(value));
  return [
    clampUnit(0.45 * scale * bend),
    clampUnit(0.95 * scale * bend),
    clampUnit(0.85 * scale * bend),
  ];
}

function mayoHandPose(bend, thumbBend) {
  return {
    fist: 0,
    fingerJoints: {
      thumb: [round(0.16 * thumbBend), round(0.65 * thumbBend), round(0.65 * thumbBend)],
      index: fingerCurl(bend, 0.94),
      middle: fingerCurl(bend, 1),
      ring: fingerCurl(bend, 1.03),
      pinky: fingerCurl(bend, 1.06),
    },
  };
}

function buildMotion(recipe) {
  const keyframes = recipe.keyframes.map(({rightDirection, ...key}) => ({
    ...key,
    rightDirection,
    rightAcross: recipe.rightAcross,
    leftWrist: mirrorPoint(key.rightWrist),
    leftElbow: mirrorPoint(key.rightElbow),
    leftDirection: [-rightDirection[0], ...rightDirection.slice(1)],
    leftAcross: [recipe.rightAcross[0], -recipe.rightAcross[1], -recipe.rightAcross[2]],
  }));
  const frames = buildFrames({...recipe, keyframes});

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 136 (PDF page 188), MAYO; awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'mayo.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referenceSection: recipe.referenceSection,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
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
      rigRightPalmScaleMin: 0.9,
      rigRightPalmScaleMax: 0.9,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.handKeyframes.map(({frame, transitionFrames, smile, bend, thumbBend}) => ({
        frame,
        transitionFrames,
        smile,
        left: mayoHandPose(bend, thumbBend),
        right: mayoHandPose(bend, thumbBend),
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(recipePath, 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'mayo.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`MAYO: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion};
